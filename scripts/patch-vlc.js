// VLC paket nakon gašenja kanala još jednom pita već ugašeni player za stanje, pa sruši cijelu aplikaciju
// ("can't get VLCObject instance"). Ovdje ugašeni player postaje null, a zakašnjeli pozivi se preskaču.
const fs = require('fs');
const path = require('path');
const file = path.join(path.dirname(require.resolve('react-native-vlc-media-player/package.json')), 'android/src/main/java/com/yuanzhou/vlc/vlcplayer/ReactVlcPlayerView.java');
let s = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
if (s.includes('// danny-tv')) process.exit(0);
const edit = (from, to) => {
  if (s.split(from).length !== 2) throw new Error('patch-vlc: paket se promijenio, ne nalazim: ' + from);
  s = s.replace(from, () => to);
};
edit('                            if (mMediaPlayer != null && !isPaused) {', '                            if (mMediaPlayer == null) return; // danny-tv\n                            if (!isPaused) {');
edit('            boolean isPlaying = mMediaPlayer.isPlaying();\n            currentTime', '            if (mMediaPlayer == null) return;\n            boolean isPlaying = mMediaPlayer.isPlaying();\n            currentTime');
edit('        final IVLCVout vout = mMediaPlayer.getVLCVout();\n        vout.removeCallback(callback);\n        vout.detachViews();', '        if (mMediaPlayer != null) {\n        final IVLCVout vout = mMediaPlayer.getVLCVout();\n        vout.removeCallback(callback);\n        vout.detachViews();\n        mMediaPlayer.setEventListener(null);');
edit('        mMediaPlayer.release();\n        libvlc.release();', '        mMediaPlayer.release();\n        mMediaPlayer = null;\n        }\n        libvlc.release();');
fs.writeFileSync(file, s);
console.log('VLC paket ispravljen');
