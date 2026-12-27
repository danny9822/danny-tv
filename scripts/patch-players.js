// Izmjene u dva paketa za reprodukciju. Pokreće se nakon svakog npm install.
// - VLC: nakon gašenja kanala paket još jednom pita već ugašeni player za stanje i sruši aplikaciju
// - oba: uz napredak šalju i podatke o slici (veličina, sličice), po njima se vidi je li se slika smrznula
// - oba: pomak zvuka, čita se iz sistemske vrijednosti dannytv.audioDelay (milisekunde, + znači kasniji zvuk)
const fs = require('fs');
const path = require('path');

function patch(pkg, file, edits) {
  const full = path.join(path.dirname(require.resolve(pkg + '/package.json')), file);
  let s = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
  let n = 0;
  for (const [from, to] of edits) {
    if (s.includes(to)) continue;
    if (s.split(from).length !== 2) throw new Error(`patch-players: ${pkg} se promijenio, ne nalazim: ${from}`);
    s = s.replace(from, () => to);
    n++;
  }
  if (n) fs.writeFileSync(full, s);
  console.log(`${pkg}: ${n} izmjena`);
}

patch('react-native-vlc-media-player', 'android/src/main/java/com/yuanzhou/vlc/vlcplayer/ReactVlcPlayerView.java', [
  ['                            if (mMediaPlayer != null && !isPaused) {', '                            if (mMediaPlayer == null) return; // danny-tv\n                            if (!isPaused) {'],
  ['            boolean isPlaying = mMediaPlayer.isPlaying();\n            currentTime', '            if (mMediaPlayer == null) return;\n            boolean isPlaying = mMediaPlayer.isPlaying();\n            currentTime'],
  ['        final IVLCVout vout = mMediaPlayer.getVLCVout();\n        vout.removeCallback(callback);\n        vout.detachViews();', '        if (mMediaPlayer != null) {\n        final IVLCVout vout = mMediaPlayer.getVLCVout();\n        vout.removeCallback(callback);\n        vout.detachViews();\n        mMediaPlayer.setEventListener(null);'],
  ['        mMediaPlayer.release();\n        libvlc.release();', '        mMediaPlayer.release();\n        mMediaPlayer = null;\n        }\n        libvlc.release();'],
  ['                                updateVideoInfo();\n                                eventEmitter.sendEvent(map, VideoEventEmitter.EVENT_PROGRESS);', '                                updateVideoInfo();\n                                dannyStats(map);\n                                eventEmitter.sendEvent(map, VideoEventEmitter.EVENT_PROGRESS);'],
  ['            mMediaPlayer = new MediaPlayer(libvlc);\n', '            mMediaPlayer = new MediaPlayer(libvlc);\n            dannyDelay = 0;\n'],
  ['    private void updateVideoInfo() {', `    private long dannyDelay = 0;

    private void dannyStats(WritableMap map) {
        long delay = Long.getLong("dannytv.audioDelay", 0L);
        if (delay != dannyDelay) {
            dannyDelay = delay;
            mMediaPlayer.setAudioDelay(delay * 1000L);
        }
        Media.VideoTrack video = mMediaPlayer.getCurrentVideoTrack();
        // za TV prijenose VLC često ne zna podatke o zapisu, ali veličinu slike javi ekranu
        boolean known = video != null && video.width > 0;
        map.putInt("vw", known ? video.width : mVideoVisibleWidth);
        map.putInt("vh", known ? video.height : mVideoVisibleHeight);
        if (video != null) {
            map.putDouble("vfps", video.frameRateDen > 0 ? (double) video.frameRateNum / video.frameRateDen : 0);
            map.putString("vcodec", video.codec);
        }
        org.videolan.libvlc.interfaces.IMedia media = mMediaPlayer.getMedia();
        if (media != null) {
            org.videolan.libvlc.interfaces.IMedia.Stats stats = media.getStats();
            if (stats != null) map.putInt("vframes", stats.displayedPictures);
            media.release();
        }
    }

    private void updateVideoInfo() {`],
]);

patch('react-native-video', 'android/src/main/java/com/brentvatne/common/react/VideoEventEmitter.kt', [
  ['class VideoEventEmitter {\n', 'class VideoEventEmitter {\n    @JvmField var dannyVideo: DoubleArray? = null\n    @JvmField var dannyCodec: String? = null\n'],
  ['                    putDouble("currentPlaybackTime", currentPlaybackTime)\n', `                    putDouble("currentPlaybackTime", currentPlaybackTime)
                    dannyVideo?.let {
                        putInt("vw", it[0].toInt())
                        putInt("vh", it[1].toInt())
                        putDouble("vfps", it[2])
                        putInt("vframes", it[3].toInt())
                    }
                    dannyCodec?.let { putString("vcodec", it) }
`],
]);
patch('react-native-video', 'android/src/main/java/com/brentvatne/exoplayer/ExoPlayerView.kt', [
  ['if (isLive && !hideLiveBadge) View.VISIBLE else View.GONE', 'View.GONE // bez crvene oznake LIVE'],
]);
patch('react-native-video', 'android/src/main/java/com/brentvatne/exoplayer/ReactExoplayerView.java', [
  // TV uživo nema trajanje, pa je paket poziciju pretvarao u besmislen broj i nije javljao napredak
  ['            if (pos > duration) {\n                pos = duration;', '            if (duration > 0 && pos > duration) {\n                pos = duration;'],
  ['                lastDuration = duration;\n                eventEmitter.onVideoProgress', `                lastDuration = duration;
                Format dannyFormat = player.getVideoFormat();
                androidx.media3.exoplayer.DecoderCounters dannyCount = player.getVideoDecoderCounters();
                if (dannyFormat != null && dannyCount != null) {
                    dannyCount.ensureUpdated();
                    eventEmitter.dannyVideo = new double[] {dannyFormat.width, dannyFormat.height, dannyFormat.frameRate, dannyCount.renderedOutputBufferCount};
                    eventEmitter.dannyCodec = dannyFormat.sampleMimeType;
                }
                eventEmitter.onVideoProgress`],
  ['                new DefaultRenderersFactory(getContext())\n                        .setExtensionRendererMode', `                new DefaultRenderersFactory(getContext()) {
                    @Override
                    protected androidx.media3.exoplayer.audio.AudioSink buildAudioSink(android.content.Context context, boolean floatOutput, boolean playbackParams) {
                        androidx.media3.exoplayer.audio.AudioSink sink = super.buildAudioSink(context, floatOutput, playbackParams);
                        if (sink == null) return null;
                        return new androidx.media3.exoplayer.audio.ForwardingAudioSink(sink) {
                            @Override
                            public long getCurrentPositionUs(boolean sourceEnded) {
                                long pos = super.getCurrentPositionUs(sourceEnded);
                                return pos == CURRENT_POSITION_NOT_SET ? pos : pos + Long.getLong("dannytv.audioDelay", 0L) * 1000L;
                            }
                        };
                    }
                }
                        .setExtensionRendererMode`],
]);
