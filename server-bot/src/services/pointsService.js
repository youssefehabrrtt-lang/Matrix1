export class PointsService {
  constructor(db, { voiceSecondsPerPoint = 3600, minRatingForPoint = 5 } = {}) {
    this.db = db;
    this.voiceSecondsPerPoint = voiceSecondsPerPoint;
    this.minRatingForPoint = minRatingForPoint;
  }

  async recordVoiceSeconds(guildId, userId, seconds, { dailyCapPoints = 12 } = {}) {
    if (!seconds || seconds <= 0) return { awarded: 0 };

    return this.db.transaction(async (tx) => {
      const user = await tx.getOrCreateUserPoints(guildId, userId);
      const totalSeconds = (user.voice_seconds_acc || 0) + seconds;
      let earnedPoints = Math.floor(totalSeconds / this.voiceSecondsPerPoint);
      const remainderSeconds = totalSeconds % this.voiceSecondsPerPoint;

      await tx.updateVoiceAcc(guildId, userId, remainderSeconds);

      if (earnedPoints > 0 && dailyCapPoints > 0) {
        const todayPoints = await tx.getTodayPointsBySource(guildId, userId, 'voice_hour');
        const remainingCap = Math.max(0, dailyCapPoints - todayPoints);
        earnedPoints = Math.min(earnedPoints, remainingCap);
      }

      if (earnedPoints > 0) {
        await tx.incrementBalance(guildId, userId, earnedPoints);
        await tx.insertTransaction({
          guildId,
          userId,
          delta: earnedPoints,
          source: 'voice_hour',
          referenceId: `voice:${userId}:${Date.now()}`,
          reason: `اكتساب ${earnedPoints} نقطة من التواجد الصوتي`,
        });
      }

      return { awarded: earnedPoints, remainderSeconds };
    });
  }

  async handleTicketRating({ guildId, ticketId, staffId, rating, comment = '' }) {
    if (!staffId || Number(rating) < this.minRatingForPoint) {
      return { awarded: false, reason: 'التقييم أقل من الحد المطلوب' };
    }

    const refId = `ticket_rating:${ticketId}`;

    return this.db.transaction(async (tx) => {
      const alreadyRewarded = await tx.hasTransaction(guildId, refId);
      if (alreadyRewarded) {
        return { awarded: false, reason: 'تم احتساب نقطة هذا التيكيت مسبقاً' };
      }

      await tx.getOrCreateUserPoints(guildId, staffId);
      await tx.incrementBalance(guildId, staffId, 1);
      await tx.insertTransaction({
        guildId,
        userId: staffId,
        delta: 1,
        source: 'ticket_rating',
        referenceId: refId,
        reason: `تقييم 5/5 على التيكيت (#${ticketId})${comment ? ` — ${comment}` : ''}`,
      });

      return { awarded: true, points: 1 };
    });
  }

  async adjustPoints({ guildId, userId, delta, reason, actorId }) {
    const amount = Number(delta);
    if (!Number.isInteger(amount) || amount === 0) {
      throw new Error('يجب أن يكون مقدار التعديل رقماً صحيحاً لا يساوي صفر');
    }

    return this.db.transaction(async (tx) => {
      const user = await tx.getOrCreateUserPoints(guildId, userId);
      const nextBalance = Math.max(0, (user.balance || 0) + amount);
      const actualDelta = nextBalance - (user.balance || 0);

      await tx.setBalance(guildId, userId, nextBalance);
      await tx.insertTransaction({
        guildId,
        userId,
        delta: actualDelta,
        source: 'admin_adjust',
        referenceId: `adjust:${actorId}:${Date.now()}`,
        reason: reason || 'تعديل يدوي بواسطة الإدارة',
      });

      return { balance: nextBalance, delta: actualDelta };
    });
  }

  async getBalance(guildId, userId) {
    return this.db.getOrCreateUserPoints(guildId, userId);
  }

  async getLeaderboard(guildId, limit = 10) {
    return this.db.getLeaderboard(guildId, limit);
  }
}
