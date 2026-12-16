(function (global) {
  'use strict';

  /* 二合一收款码：把微信、支付宝个人收款码重新生成后物理叠合成一张图。
     合并思路参考公开项目 uxiaohan/PayQrcode 的说明，实际解码/生成使用
     jsQR（Apache-2.0）和 qrcode（MIT）。所有处理都在本机完成。 */
  var DEFAULT_SIZE = 720;
  var HIDE_RATIO = 0.5;

  function detectKind(value) {
    var text = String(value || '').trim();
    if (!text) return '';
    if (/^wxp:\/\//i.test(text)) return 'wechat';
    var lower = text.toLowerCase();
    if (lower.indexOf('weixin.qq.com') >= 0 || lower.indexOf('wechatpay.cn') >= 0) {
      return 'wechat';
    }
    if (/^https?:\/\/(?:[^/]+\.)?alipay\.com(?:\/|$)/i.test(text)) return 'alipay';
    return '';
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || '')) {
        reject(new Error('请选择收款码图片'));
        return;
      }
      if (file.size > 12 * 1024 * 1024) {
        reject(new Error('图片超过 12MB，请先压缩'));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('图片读取失败')); };
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(dataUrl) {
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onerror = function () { reject(new Error('图片格式无法识别')); };
      image.onload = function () { resolve(image); };
      image.src = dataUrl;
    });
  }

  function decodeDataUrl(dataUrl) {
    return loadImage(dataUrl).then(function (image) {
      var scale = Math.min(1, 1400 / Math.max(image.width || 1, image.height || 1));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((image.width || 1) * scale));
      canvas.height = Math.max(1, Math.round((image.height || 1) * scale));
      var context = canvas.getContext('2d');
      if (!context) throw new Error('当前设备无法处理图片');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      var imageData = context.getImageData(0, 0, canvas.width, canvas.height);
      if (typeof global.jsQR !== 'function') {
        throw new Error('二维码解析组件未加载，请刷新页面后重试');
      }
      var result = global.jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth'
      });
      if (!result || !result.data) {
        throw new Error('二维码识别失败，请上传清晰的收款码原图');
      }
      return String(result.data);
    });
  }

  function createQrCanvas(text, size) {
    if (!global.QRCode || typeof global.QRCode.toCanvas !== 'function') {
      return Promise.reject(new Error('二维码生成组件未加载，请刷新页面后重试'));
    }
    var canvas = document.createElement('canvas');
    return global.QRCode.toCanvas(canvas, text, {
      errorCorrectionLevel: 'H',
      width: size || DEFAULT_SIZE,
      margin: 0,
      color: { dark: '#000000', light: '#ffffff' }
    }).then(function () { return canvas; });
  }

  function compose(wechatCanvas, alipayCanvas, size) {
    size = size || DEFAULT_SIZE;
    var output = document.createElement('canvas');
    output.width = size;
    output.height = size;
    var context = output.getContext('2d');
    if (!context) throw new Error('当前设备无法处理图片');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size, size);
    context.drawImage(wechatCanvas, 0, 0, size, size);

    // 复制支付宝码并清空右下角，旋转 180° 后叠到微信码右下象限。
    var alipay = document.createElement('canvas');
    alipay.width = alipayCanvas.width;
    alipay.height = alipayCanvas.height;
    var alipayContext = alipay.getContext('2d');
    if (!alipayContext) throw new Error('当前设备无法处理图片');
    alipayContext.drawImage(alipayCanvas, 0, 0);
    var clearWidth = (Math.min(alipay.width, alipay.height) / 2) * HIDE_RATIO;
    alipayContext.clearRect(alipay.width / 2, alipay.height - clearWidth, alipay.width / 2, clearWidth);

    context.save();
    context.translate(size, size);
    context.rotate(Math.PI);
    context.drawImage(alipay, 0, 0, size / 2, size / 2);
    context.restore();
    return output;
  }

  function mergeDataUrls(wechatDataUrl, alipayDataUrl, options) {
    var size = (options && options.size) || DEFAULT_SIZE;
    return Promise.all([
      decodeDataUrl(wechatDataUrl),
      decodeDataUrl(alipayDataUrl)
    ]).then(function (texts) {
      var wechatText = texts[0];
      var alipayText = texts[1];
      if (detectKind(wechatText) !== 'wechat') {
        throw new Error('识别到的不是微信收款码，请上传微信个人收款码原图');
      }
      if (detectKind(alipayText) !== 'alipay') {
        throw new Error('识别到的不是支付宝收款码，请上传支付宝个人收款码原图');
      }
      return Promise.all([
        createQrCanvas(wechatText, size),
        createQrCanvas(alipayText, size)
      ]);
    }).then(function (canvases) {
      var output = compose(canvases[0], canvases[1], size);
      return output.toDataURL('image/png');
    });
  }

  global.PayQrMerge = {
    DEFAULT_SIZE: DEFAULT_SIZE,
    HIDE_RATIO: HIDE_RATIO,
    detectKind: detectKind,
    readFileAsDataUrl: readFileAsDataUrl,
    decodeDataUrl: decodeDataUrl,
    createQrCanvas: createQrCanvas,
    compose: compose,
    mergeDataUrls: mergeDataUrls
  };
})(window);
