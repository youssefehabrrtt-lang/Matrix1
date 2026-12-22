export class VoiceTracker {
  constructor(pointsService, options = {}) {
    this.pointsService = pointsService;
    this.dailyVoiceCapPoints = Number(options.dailyVoiceCapPoints ?? 12);
    this.flushIntervalMs = Number(options.flushIntervalMs ?? 60_000);
    this.pointsPerMinute = Number(options.pointsPerMinute ?? 0.2);
    this.onPointsAwarded = null;

    this.sessions = new Map(); // key: `${guildId}:${userId}` -> { guildId, userId, lastTickAt }
    this.timer = null;
  }

  _key(guildId, userId) {
    return `${guildId}:${userId}`;
  }

  _getTransactionRunner() {
    if (typeof this.pointsService?.transaction === 'function') {
      return (fn) => this.pointsService.transaction(fn);
    }
    if (typeof this.pointsService?.db?.transaction === 'function') {
      return (fn) => this.pointsService.db.transaction(fn);
    }
    return null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.flushAll().catch((err) => {
        console.error('[VOICE TRACKER FLUSH ERROR]:', err);
      });
    }, this.flushIntervalMs);
    if (typeof this.timer.unref === 'function') this.timer.unref();
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  async handleVoiceStateUpdate(oldState, newState) {
    const member = newState?.member || oldState?.member;
    if (!member || member.user?.bot) return;

    const guildId = newState?.guild?.id || oldState?.guild?.id;
    const userId = member.id;
    if (!guildId || !userId) return;

    const oldChannelId = oldState?.channelId || null;
    const newChannelId = newState?.channelId || null;

    // دخول روم صوتي
    if (!oldChannelId && newChannelId) {
      this.sessions.set(this._key(guildId, userId), {
        guildId,
        userId,
        lastTickAt: Date.now(),
      });
      return;
    }

    // خروج من الروم الصوتي
    if (oldChannelId && !newChannelId) {
      await this._settleSession(guildId, userId, Date.now());
      this.sessions.delete(this._key(guildId, userId));
      return;
    }

    // انتقال بين رومات صوتية: نسوّي الوقت السابق ونكمل الجلسة
    if (oldChannelId && newChannelId && oldChannelId !== newChannelId) {
      await this._settleSession(guildId, userId, Date.now());
      this.sessions.set(this._key(guildId, userId), {
        guildId,
        userId,
        lastTickAt: Date.now(),
      });
    }
  }

  async flushAll() {
    const now = Date.now();
    const entries = [...this.sessions.entries()];

    for (const [key, session] of entries) {
      try {
        await this._settleSession(session.guildId, session.userId, now);
        const current = this.sessions.get(key);
        if (current) current.lastTickAt = now;
      } catch (err) {
        console.error(`[VOICE TRACKER SESSION ERROR ${key}]:`, err);
      }
    }
  }

  async _settleSession(guildId, userId, now) {
    const key = this._key(guildId, userId);
    const session = this.sessions.get(key);
    const runTx = this._getTransactionRunner();
    if (!session || !runTx) return;

    const elapsedSeconds = Math.max(0, Math.floor((now - session.lastTickAt) / 1000));
    if (elapsedSeconds <= 0) return;

    let awardedPayload = null;

    await runTx(async (tx) => {
      const row = await tx.getOrCreateUserPoints(guildId, userId);
      const totalSeconds = Number(row?.voice_seconds_acc || 0) + elapsedSeconds;

      const fullMinutes = Math.floor(totalSeconds / 60);
      const remainderSeconds = totalSeconds % 60;
      await tx.updateVoiceAcc(guildId, userId, remainderSeconds);

      if (fullMinutes <= 0) return;

      const rawEarned = Number((fullMinutes * this.pointsPerMinute).toFixed(2));
      if (rawEarned <= 0) return;

      const todayEarned = Number(
        (await tx.getTodayPointsBySource(guildId, userId, 'voice_hour')) || 0
      );
      const remainingCap = Math.max(
        0,
        Number((this.dailyVoiceCapPoints - todayEarned).toFixed(2))
      );
      const earned = Math.min(rawEarned, remainingCap);

      if (earned <= 0) return;

      await tx.incrementBalance(guildId, userId, earned);
      await tx.insertTransaction({
        guildId,
        userId,
        delta: earned,
        source: 'voice_hour',
        referenceId: `voice:${guildId}:${userId}:${now}`,
        reason: `Voice activity (${fullMinutes}m)`,
      });

      const updated = await tx.getOrCreateUserPoints(guildId, userId);

      awardedPayload = {
        guildId,
        userId,
        earned,
        balance: updated?.balance ?? 0,
        source: 'voice_hour',
        reason: `نشاط صوتي (${fullMinutes} دقيقة)`,
      };
    });

    if (awardedPayload && typeof this.onPointsAwarded === 'function') {
      await this.onPointsAwarded(awardedPayload).catch((err) => {
        console.error('[VOICE TRACKER CALLBACK ERROR]:', err);
      });
    }
  }
}
