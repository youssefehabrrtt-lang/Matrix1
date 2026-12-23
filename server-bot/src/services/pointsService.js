const RATING_POINTS_MAP = {
  5: 1,
  4: 1,
  3: 0,
  2: 0,
  1: 0,
};

function toWholeNumber(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.trunc(numeric);
}

export class PointsService {
  constructor(db, { voiceSecondsPerPoint = 3600, minRatingForPoint = 4 } = {}) {
    this.db = db;
    this.voiceSecondsPerPoint = Math.max(1, toWholeNumber(voiceSecondsPerPoint) || 3600);
    this.minRatingForPoint = toWholeNumber(minRatingForPoint) || 4;
  }

  getPointsForRating(rating) {
    const numeric = Number(rating);
    if (!Number.isFinite(numeric) || numeric < this.minRatingForPoint) {
      return 0;
    }
    return toWholeNumber(RATING_POINTS_MAP[numeric] ?? 0);
  }

  async recordVoiceSeconds(guildId, userId, seconds, { dailyCapPoints = 12 } = {}) {
    const numericSeconds = Number(seconds);
    if (!guildId || !userId || !Number.isFinite(numericSeconds) || numericSeconds <= 0) {
      return { awarded: 0, balance: null, remainderSeconds: 0 };
    }

    return this.db.transaction(async (tx) => {
      const user = await tx.getOrCreateUserPoints(guildId, userId);
      const totalSeconds = Math.max(0, toWholeNumber(user?.voice_seconds_acc) + numericSeconds);
      let earnedPoints = Math.floor(totalSeconds / this.voiceSecondsPerPoint);
      const remainderSeconds = totalSeconds % this.voiceSecondsPerPoint;

      await tx.updateVoiceAcc(guildId, userId, remainderSeconds);

      let balance = Math.max(0, toWholeNumber(user?.balance));
      const cap = Math.max(0, toWholeNumber(dailyCapPoints));

      if (earnedPoints > 0 && cap > 0) {
        const todayPoints = Math.max(
          0,
          toWholeNumber(await tx.getTodayPointsBySource(guildId, userId, 'voice_hour'))
        );
        const remainingCap = Math.max(0, cap - todayPoints);
        earnedPoints = Math.min(earnedPoints, remainingCap);
      }

      if (earnedPoints > 0) {
        await tx.incrementBalance(guildId, userId, earnedPoints);
        balance += earnedPoints;
        await tx.insertTransaction({
          guildId,
          userId,
          delta: earnedPoints,
          source: 'voice_hour',
          referenceId: `voice:${guildId}:${userId}:${Date.now()}`,
          reason: `اكتساب ${earnedPoints} نقطة من التواجد الصوتي (ساعة لكل نقطة)`,
        });
      }

      return { awarded: earnedPoints, balance, remainderSeconds };
    });
  }

  async handleTicketRating({ guildId, ticketId, staffId, rating, points = null, comment = '' }) {
    const numericRating = Number(rating);
    const pointsToAward =
      points !== null && Number.isFinite(Number(points))
        ? Math.max(0, toWholeNumber(points))
        : this.getPointsForRating(numericRating);

    if (!guildId || !ticketId || !staffId || numericRating < this.minRatingForPoint || pointsToAward <= 0) {
      return { awarded: false, points: 0, balance: null, reason: 'التقييم أقل من الحد المطلوب' };
    }

    const refId = `ticket_rating:${guildId}:${ticketId}`;

    return this.db.transaction(async (tx) => {
      const alreadyRewarded = await tx.hasTransaction(guildId, refId);
      if (alreadyRewarded) {
        const existing = await tx.getOrCreateUserPoints(guildId, staffId);
        return {
          awarded: false,
          points: 0,
          balance: Math.max(0, toWholeNumber(existing?.balance)),
          reason: 'تم احتساب نقطة هذا التيكيت مسبقاً',
        };
      }

      const user = await tx.getOrCreateUserPoints(guildId, staffId);
      await tx.incrementBalance(guildId, staffId, pointsToAward);
      const balance = Math.max(0, toWholeNumber(user?.balance)) + pointsToAward;

      await tx.insertTransaction({
        guildId,
        userId: staffId,
        delta: pointsToAward,
        source: 'ticket_rating',
        referenceId: refId,
        reason: `تقييم ${numericRating}/5 على التيكيت (#${ticketId})${comment ? ` — ${comment}` : ''}`,
      });

      return { awarded: true, points: pointsToAward, balance };
    });
  }

  async adjustPoints({ guildId, userId, delta, reason, actorId }) {
    const amount = toWholeNumber(delta);
    if (amount === 0) {
      throw new Error('يجب أن يكون مقدار التعديل رقماً صحيحاً لا يساوي صفر');
    }

    return this.db.transaction(async (tx) => {
      const user = await tx.getOrCreateUserPoints(guildId, userId);
      const currentBalance = Math.max(0, toWholeNumber(user?.balance));
      const nextBalance = Math.max(0, currentBalance + amount);
      const actualDelta = nextBalance - currentBalance;

      if (actualDelta === 0) {
        return { balance: nextBalance, delta: 0, skipped: true };
      }

      await tx.setBalance(guildId, userId, nextBalance);
      await tx.insertTransaction({
        guildId,
        userId,
        delta: actualDelta,
        source: 'admin_adjust',
        referenceId: `adjust:${guildId}:${actorId || 'system'}:${Date.now()}`,
        reason: reason || 'تعديل يدوي بواسطة الإدارة',
      });

      return { balance: nextBalance, delta: actualDelta, skipped: false };
    });
  }

  async getBalance(guildId, userId) {
    return this.db.getOrCreateUserPoints(guildId, userId);
  }

  async getLeaderboard(guildId, limit = 10) {
    return this.db.getLeaderboard(guildId, limit);
  }
}
