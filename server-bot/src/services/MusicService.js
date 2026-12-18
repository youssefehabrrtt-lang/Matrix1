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
    return new EmbedBuilder()
      .setColor(0x5865f2)
      .setDescription(
        [
          `# 🎵 يتم التشغيل الآن`,
          `## ${track.title}`,
          `- **المدة:** ${track.duration || 'غير معروف'}`,
          `- **التكرار:** ${state.loop ? 'مفعّل 🔁' : 'مغلق'}`,
          `- **في الانتظار:** ${Math.max(0, state.tracks.length - 1)}`,
        ].join('\n')
      )
      .setThumbnail(track.thumbnail || null);
  }

  async playTrack(guild, voiceChannel, textChannel, query, requestedBy) {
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
        resource: null,
        volume: 0.7,
      };
      this.queues.set(guild.id, state);

      player.on(AudioPlayerStatus.Idle, () => {
        if (!state.loop) state.tracks.shift();
        if (state.tracks.length > 0) {
          this._startCurrent(state).catch(() => null);
        } else {
          this.stop(guild.id);
        }
      });

      connection.on(VoiceConnectionStatus.Disconnected, async () => {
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
    if (!results.length) throw new Error('لم يتم العثور على نتيجة.');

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
    if (!track) return;

    const stream = await play.stream(track.url);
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
  }

  togglePause(guildId) {
    const state = this.queues.get(guildId);
    if (!state) return null;
    if (state.paused) {
      state.player.unpause();
      state.paused = false;
      return 'resumed';
    } else {
      state.player.pause();
      state.paused = true;
      return 'paused';
    }
  }

  skip(guildId) {
    const state = this.queues.get(guildId);
    if (!state) return false;
    state.loop = false;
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
    const vol = Math.min(200, Math.max(0, percent)) / 100;
    state.volume = vol;
    state.resource?.volume?.setVolume(vol);
    return Math.round(vol * 100);
  }

  stop(guildId) {
    const state = this.queues.get(guildId);
    if (!state) return false;
    state.tracks = [];
    state.player.stop();
    state.connection.destroy();
    this.queues.delete(guildId);
    return true;
  }
}
