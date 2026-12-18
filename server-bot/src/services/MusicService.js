import { joinVoiceChannel, createAudioPlayer, createAudioResource, AudioPlayerStatus } from '@discordjs/voice';
import play from 'play-dl';

export class MusicService {
  constructor() {
    this.queues = new Map();
  }

  async playTrack(guild, voiceChannel, query) {
    let state = this.queues.get(guild.id);
    if (!state) {
      const connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: guild.id,
        adapterCreator: guild.voiceAdapterCreator,
      });
      const player = createAudioPlayer();
      connection.subscribe(player);
      state = { connection, player, tracks: [] };
      this.queues.set(guild.id, state);

      player.on(AudioPlayerStatus.Idle, () => {
        state.tracks.shift();
        if (state.tracks.length) this._startCurrent(state);
      });
    }

    const info = await play.search(query, { limit: 1 });
    if (!info.length) throw new Error('لم يتم العثور على نتيجة.');

    state.tracks.push({ title: info[0].title, url: info[0].url });
    if (state.tracks.length === 1) await this._startCurrent(state);
    return state.tracks[state.tracks.length - 1];
  }

  async _startCurrent(state) {
    const stream = await play.stream(state.tracks[0].url);
    const resource = createAudioResource(stream.stream, { inputType: stream.type });
    state.player.play(resource);
  }
}
