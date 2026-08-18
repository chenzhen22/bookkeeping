// utils/voice.js
// 语音录制/上传/播放封装（微信小程序 RecorderManager + 云存储 + InnerAudioContext）

function createRecorder() {
  const rec = wx.getRecorderManager();
  return {
    start() {
      rec.start({ duration: 60000, format: 'aac', sampleRate: 44100, numberOfChannels: 1 });
    },
    stop() { rec.stop(); },
    onStop(fn) { rec.onStop(res => fn(res.tempFilePath, res.duration || 0)); },
    onError(fn) { rec.onError(fn); },
  };
}

function uploadVoice(filePath) {
  return new Promise((resolve, reject) => {
    const ts = Date.now();
    wx.cloud.uploadFile({
      cloudPath: 'messages/voice/' + ts + '.mp3',
      filePath,
      success: res => resolve(res.fileID),
      fail: err => reject(err),
    });
  });
}

function playVoice(fileID) {
  const audio = wx.createInnerAudioContext();
  audio.src = fileID;
  audio.play();
  return audio;
}

module.exports = { createRecorder, uploadVoice, playVoice };
