import {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState,
} from '@discordjs/voice';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import play from 'play-dl';

const PURPLE_ACCENT = 0x8b5cf6;

export class MusicService {
  constructor() {
    this.queues = new Map(); // guildId -> state
  }

  getQueue(guildId) {
    return this.queues.get(guildId);
  }

  buildControlsRow() {
    return new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('music_pause').setEmoji('⏯️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('music_skip').setEmoji('⏭️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('music_loop').setEmoji('🔁').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('music_queue').setEmoji('📜').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('music_stop').setEmoji('⏹️').setStyle(ButtonStyle.Danger)
    );
  }

  buildNowPlayingEmbed(track, state) {
    const embed = new EmbedBuilder()
      .setColor(PURPLE_ACCENT)
      .setDescription(
        [
          '# 🎵 يتم التشغيل الآن',
          `## ${track.title}`,
          `- **المدة:** ${track.duration || 'غير معروف'}`,
          `- **التكرار:** ${state.loop ? 'مفعّل 🔁' : 'مغلق'}`,
          `- **في الانتظار:** ${Math.max(0, state.tracks.length - 1)}`,
        ].join('\n')
      )
      .setThumbnail(track.thumbnail || null);

    if (process.env.BANNER_URL) embed.setImage(process.env.BANNER_URL);
    return embed;
  }

  async playTrack(guild, voiceChannel, textChannel, query, requestedBy) {
    if (!guild || !voiceChannel) {
      throw new Error('بيانات الغرفة الصوتية غير مكتملة.');
    }

    let state = this.queues.get(guild.id);
    if (!state) {
      const connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
      });

      const player = createAudioPlayer();
      connection.subscribe(player);

      state = {
        guildId: guild.id,
        connection,
        player,
        textChannel,
        tracks: [],
        loop: false,
        paused: false,
        stopping: false,
        skipping: false,
        resource: null,
        volume: 0.7,
      };
      this.queues.set(guild.id, state);

      player.on(AudioPlayerStatus.Idle, () => {
        if (state.stopping) return;
        if (state.skipping) {
          state.skipping = false;
          state.tracks.shift();
        } else if (!state.loop) {
          state.tracks.shift();
        }

        if (state.tracks.length > 0) {
          this._startCurrent(state).catch(() => null);
        } else {
          this.stop(guild.id);
        }
      });

      player.on('error', (err) => {
        console.warn(`[MUSIC PLAYER ERROR] ${guild.id}:`, err?.message || err);
        if (state.stopping) return;
        state.tracks.shift();
        if (state.tracks.length > 0) {
          this._startCurrent(state).catch(() => null);
        } else {
          this.stop(guild.id);
        }
      });

      connection.on(VoiceConnectionStatus.Disconnected, async () => {
        if (state.stopping) return;
        try {
          await Promise.race([
            entersState(connection, VoiceConnectionStatus.Signalling, 5000),
            entersState(connection, VoiceConnectionStatus.Connecting, 5000),
          ]);
        } catch {
          this.stop(guild.id);
        }
      });
    }

    state.textChannel = textChannel;
    const results = await play.search(query, { limit: 1 });
    if (!results?.length) throw new Error('لم يتم العثور على نتيجة.');

    const item = results[0];
    const track = {
      title: item.title,
      url: item.url,
      duration: item.durationRaw,
      thumbnail: item.thumbnails?.[0]?.url || null,
      requestedBy,
    };

    state.tracks.push(track);

    if (state.tracks.length === 1) {
      await this._startCurrent(state);
    }

    return { track, position: state.tracks.length, state };
  }

  async _startCurrent(state) {
    const track = state.tracks[0];
    if (!track || state.stopping) return;

    try {
      const stream = await play.stream(track.url);
      if (state.stopping) return;

      const resource = createAudioResource(stream.stream, {
        inputType: stream.type,
        inlineVolume: true,
      });
      resource.volume?.setVolume(state.volume);
      state.resource = resource;
      state.paused = false;
      state.player.play(resource);

      if (state.textChannel?.isTextBased()) {
        await state.textChannel
          .send({
            embeds: [this.buildNowPlayingEmbed(track, state)],
            components: [this.buildControlsRow()],
          })
          .catch(() => null);
      }
    } catch (err) {
      console.warn(`[MUSIC STREAM ERROR] ${state.guildId}:`, err?.message || err);
      state.tracks.shift();
      if (state.tracks.length > 0 && !state.stopping) {
        await this._startCurrent(state).catch(() => null);
      } else {
        this.stop(state.guildId);
      }
    }
  }

  togglePause(guildId) {
    const state = this.queues.get(guildId);
    if (!state) return null;

    if (state.player.state.status === AudioPlayerStatus.Paused || state.paused) {
      state.player.unpause();
      state.paused = false;
      return 'resumed';
    }

    state.player.pause();
    state.paused = true;
    return 'paused';
  }

  skip(guildId) {
    const state = this.queues.get(guildId);
    if (!state || state.stopping) return false;
    state.loop = false;
    state.skipping = true;
    state.player.stop();
    return true;
  }

  toggleLoop(guildId) {
    const state = this.queues.get(guildId);
    if (!state) return null;
    state.loop = !state.loop;
    return state.loop;
  }

  setVolume(guildId, percent) {
    const state = this.queues.get(guildId);
    if (!state) return null;
    const vol = Math.min(200, Math.max(0, Number(percent) || 0)) / 100;
    state.volume = vol;
    state.resource?.volume?.setVolume(vol);
    return Math.round(vol * 100);
  }

  stop(guildId) {
    const state = this.queues.get(guildId);
    if (!state) return false;
    state.stopping = true;
    state.tracks = [];
    state.resource = null;
    this.queues.delete(guildId);
    try {
      state.player.stop(true);
    } catch {
      // تجاهل خطأ الإيقاف
    }
    try {
      if (state.connection.state.status !== VoiceConnectionStatus.Destroyed) {
        state.connection.destroy();
      }
    } catch {
      // تجاهل خطأ التدمير
    }
    return true;
  }
}
