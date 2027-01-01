/* 统一指纹探针（单一数据源）
 *
 * 被两处加载：
 *   1. 扩展弹窗 popup.html —— 通过 scripting.executeScript 注入当前页面主世界执行。
 *      executeScript 会把函数序列化后注入，因此本函数必须自包含：不引用任何外部变量或函数。
 *      注入失败（about: 页、受限页面）时在扩展环境直接调用。
 *   2. 整页自检 verify/index.html —— <script src="../extension/probe-core.js"> 后调用。
 *
 * 返回 { items: [{ g, name, value, v, note }] }，v ∈ ok | off | warn | info。
 * 只读本地浏览器 API，不发任何网络请求。
 */
async function probeCore() {
  var items = [];
  function add(g, name, value, verdict, note) {
    items.push({
      g: g,
      name: name,
      value: (value === null || value === undefined) ? '—' : String(value),
      v: verdict || 'info',
      note: note || ''
    });
  }
  function hash(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  /* ---------- 基础环境 ---------- */
  var G = '基础环境';
  var ua = navigator.userAgent;
  add(G, 'User-Agent', ua, /Firefox\//.test(ua) ? 'info' : 'warn', 'RFP 固定为通用版本，版本号随内核更新');
  var langs = navigator.languages || [navigator.language];
  var langNorm = (langs.length === 1 && langs[0] === 'en-US') || (langs.length === 2 && langs[0] === 'en-US' && langs[1] === 'en');
  add(G, 'languages', langs.join(', '), langNorm ? 'ok' : 'warn', '目标值 en-US, en');
  add(G, 'language', navigator.language, navigator.language === 'en-US' ? 'ok' : 'warn');
  add(G, 'Accept-Language', langs.join(','), 'info', '随请求头发送');

  var off = new Date().getTimezoneOffset(), tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { }
  add(G, '时区', tz || '未知', off === 0 ? 'ok' : 'warn', off === 0 ? '偏移已归零；RFP 下区名可能每会话随机' : '与 IP 地理不一致本身就是强信号');
  add(G, 'UTC 偏移（分钟）', off, off === 0 ? 'ok' : 'warn');

  var hc = navigator.hardwareConcurrency;
  add(G, 'hardwareConcurrency', hc, (hc === 2 || hc === 4 || hc === 8) ? 'ok' : 'warn', 'RFP 下会给出通用值（2/4/8）');
  add(G, 'deviceMemory', navigator.deviceMemory === undefined ? '未暴露' : navigator.deviceMemory, navigator.deviceMemory === undefined ? 'off' : 'warn');
  var tp = navigator.maxTouchPoints;
  add(G, 'maxTouchPoints', tp, (tp === 0 || tp === 1 || tp === 5 || tp === 10) ? 'ok' : 'warn', 'RFP 下会给出通用值');
  add(G, 'platform', navigator.platform, 'info');
  add(G, 'cookieEnabled', navigator.cookieEnabled, 'info');
  add(G, 'doNotTrack', navigator.doNotTrack === null ? '未设置' : navigator.doNotTrack, 'info');
  add(G, 'globalPrivacyControl', navigator.globalPrivacyControl === undefined ? '未设置' : navigator.globalPrivacyControl, 'info');
  add(G, 'webdriver', String(navigator.webdriver), navigator.webdriver ? 'warn' : 'ok', '自动化特征');
  add(G, '插件数', navigator.plugins ? navigator.plugins.length : 0, 'info');

  /* ---------- 屏幕与窗口 ---------- */
  G = '屏幕与窗口';
  add(G, 'screen', screen.width + ' × ' + screen.height, 'info');
  add(G, '可用区域', screen.availWidth + ' × ' + screen.availHeight, 'info');
  var iw = window.innerWidth, ih = window.innerHeight;
  var boxed = iw % 200 === 0 && ih % 200 === 0;
  add(G, '窗口内尺寸', iw + ' × ' + ih, boxed ? 'ok' : 'warn', boxed ? '已量化到 200 的倍数（letterboxing）' : '未量化，窗口尺寸组合可能很独特');
  var dpr = window.devicePixelRatio;
  add(G, 'devicePixelRatio', dpr, (dpr === 1 || dpr === 2) ? 'ok' : 'warn', 'RFP 下会给出通用值');
  add(G, 'colorDepth', screen.colorDepth, screen.colorDepth === 24 ? 'ok' : 'warn', 'RFP 固定为 24');
  add(G, 'outer 尺寸', window.outerWidth + ' × ' + window.outerHeight, 'info');

  /* ---------- 渲染面：Canvas ---------- */
  G = '渲染面';
  try {
    function draw(seed) {
      var c = document.createElement('canvas');
      c.width = 280; c.height = 60;
      var ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillStyle = '#f60'; ctx.fillRect(0, 0, 280, 60);
      ctx.fillStyle = '#069'; ctx.fillText('指纹自检 Fingerprint ' + seed, 4, 8);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.arc(200 + seed * 3, 30, 20, 0, Math.PI * 2); ctx.stroke();
      return c.toDataURL();
    }
    var a = draw(1);
    if (a === null) {
      add(G, 'Canvas 2D', '无 2D 上下文', 'off');
    } else {
      var a2 = draw(1), b = draw(2);
      if (a === a2 && a === b) {
        add(G, 'Canvas 2D', '输出已被清空（RFP 生效）', 'off', '不同内容得到相同结果');
      } else if (a !== a2) {
        add(G, 'Canvas 2D', '输出已随机化', 'ok', '同样内容两次读取结果不同，无法跨站关联');
      } else {
        add(G, 'Canvas 2D 哈希', hash(a), 'warn', '可被读取；RFP 下通常被授权弹窗拦截或输出空白');
        add(G, 'Canvas 数据长度', a.length, 'info');
      }
    }
  } catch (e) {
    add(G, 'Canvas 2D', '读取被拒绝：' + e.message, 'off');
  }

  /* ---------- 渲染面：WebGL ---------- */
  var gl = null;
  try { gl = document.createElement('canvas').getContext('webgl') || document.createElement('canvas').getContext('experimental-webgl'); } catch (e) { }
  if (!gl) {
    add(G, 'WebGL', '已禁用（getContext 返回 null）', 'off');
  } else {
    var vendor = gl.getParameter(gl.VENDOR);
    var renderer = gl.getParameter(gl.RENDERER);
    try {
      var dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        vendor = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
        renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      }
    } catch (e) { }
    add(G, 'WebGL 厂商', vendor, 'warn');
    add(G, 'WebGL 渲染器', renderer, 'warn', 'GPU 型号 + 驱动版本，唯一性很高');
    add(G, 'WebGL 参数哈希', hash([gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_VIEWPORT_DIMS)].join('|')), 'info');
  }

  /* ---------- 渲染面：WebAudio ---------- */
  try {
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) {
      add(G, 'AudioContext', '不可用（已禁用）', 'off');
    } else {
      var ac = new Ctx(1, 44100, 44100);
      var osc = ac.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = 10000;
      var comp = ac.createDynamicsCompressor();
      osc.connect(comp);
      comp.connect(ac.destination);
      osc.start(0);
      var buf = await ac.startRendering();
      var d = buf.getChannelData(0), sum = 0;
      for (var i = 0; i < d.length; i++) sum += Math.abs(d[i]);
      add(G, 'AudioContext 指纹', sum.toFixed(6) + ' / ' + hash(String(sum)), 'warn', '振荡器输出可被哈希，用于跨站识别');
    }
  } catch (e) {
    add(G, 'AudioContext', '不可用', 'off');
  }

  /* ---------- 渲染面：字体 ---------- */
  try {
    var flist = ['Arial', 'Arial Black', 'Calibri', 'Cambria', 'Candara', 'Comic Sans MS', 'Consolas',
      'Courier New', 'Georgia', 'Impact', 'Lucida Console', 'Segoe UI', 'Tahoma', 'Times New Roman',
      'Trebuchet MS', 'Verdana', 'Microsoft YaHei', 'Microsoft YaHei UI', 'SimSun', 'SimHei', 'KaiTi',
      'FangSong', 'DengXian', 'NSimSun', '宋体', '微软雅黑', '黑体', '楷体', '等线', '仿宋'];
    var bases = ['monospace', 'sans-serif', 'serif'];
    var span = document.createElement('span');
    span.style.cssText = 'position:absolute;left:-9999px;top:0;font-size:72px;white-space:nowrap;visibility:hidden';
    span.textContent = 'mmmmmmmmmmlli汉字测试';
    (document.body || document.documentElement).appendChild(span);
    var baseW = {};
    bases.forEach(function (x) { span.style.fontFamily = x; baseW[x] = span.getBoundingClientRect().width; });
    var found = [];
    flist.forEach(function (f) {
      for (var j = 0; j < bases.length; j++) {
        span.style.fontFamily = '"' + f + '", ' + bases[j];
        if (Math.abs(span.getBoundingClientRect().width - baseW[bases[j]]) > 0.1) {
          if (found.indexOf(f) === -1) found.push(f);
          break;
        }
      }
    });
    span.remove();
    var shown = found.length ? found.slice(0, 14).join('、') + (found.length > 14 ? ' …' : '') : '（无）';
    add(G, '已探测到的字体数', found.length + ' / ' + flist.length, found.length === 0 ? 'ok' : 'info', shown);
  } catch (e) { }

  /* ---------- 网络与协议：WebRTC ---------- */
  G = '网络与协议';
  if (typeof RTCPeerConnection === 'undefined') {
    add(G, 'WebRTC', '不可用（已禁用）', 'off');
  } else {
    var cands = await new Promise(function (resolve) {
      var pc = null, done = false, list = [], timer = null;
      function fin() {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        try { pc.close(); } catch (e) { }
        resolve(list);
      }
      try {
        pc = new RTCPeerConnection({ iceServers: [] });
        pc.onicecandidate = function (e) { if (!e.candidate) fin(); else list.push(e.candidate.candidate); };
        pc.createDataChannel('x');
        timer = setTimeout(fin, 2000);
        pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).catch(fin);
      } catch (e) { fin(); }
    });
    var ips = [];
    cands.forEach(function (c) {
      var m = /candidate:\S+ \d+ \S+ \d+ (\S+) \d+ typ/.exec(c);
      if (m) ips.push(m[1]);
    });
    ips = ips.filter(function (v, idx, arr) { return arr.indexOf(v) === idx; });
    var real = ips.filter(function (x) { return !/\.local$/.test(x); });
    if (!ips.length) add(G, 'WebRTC 候选地址', '无（已关闭或无可用地址）', 'off');
    else add(G, 'WebRTC 候选地址', ips.join(', '), real.length ? 'warn' : 'ok', real.length ? '出现真实地址，代理会被绕过' : '仅 mDNS 混淆地址');
  }

  /* ---------- 其它旁路 ---------- */
  G = '其它旁路';
  var uad = navigator.userAgentData;
  add(G, 'Client Hints', uad ? JSON.stringify(uad.brands || []) : '未暴露', uad ? 'warn' : 'off', 'Chromium 专有，会额外暴露架构与型号');
  add(G, 'Battery API', ('getBattery' in navigator) ? '可用' : '不可用', ('getBattery' in navigator) ? 'warn' : 'off');
  var voices = (window.speechSynthesis && speechSynthesis.getVoices) ? speechSynthesis.getVoices().length : -1;
  add(G, 'SpeechSynthesis 语音', voices < 0 ? '不可用' : voices + ' 个', voices < 0 ? 'off' : 'warn', '系统语音包列表也是指纹');
  add(G, '网络信息 connection', navigator.connection ? (navigator.connection.effectiveType || '可用') : '未暴露', navigator.connection ? 'warn' : 'off');
  var ls = false;
  try { localStorage.setItem('__probe', '1'); localStorage.removeItem('__probe'); ls = true; } catch (e) { }
  add(G, 'localStorage', ls ? '可用' : '不可用', 'info');
  add(G, 'IndexedDB', ('indexedDB' in window) ? '可用' : '不可用', 'info');
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      add(G, '媒体设备枚举', '不可用', 'off');
    } else {
      var devs = await navigator.mediaDevices.enumerateDevices();
      add(G, '媒体设备枚举', devs.length + ' 个', devs.length ? 'warn' : 'off', '设备数量与标签可用于识别');
    }
  } catch (e) {
    add(G, '媒体设备枚举', '被拒绝', 'off');
  }
  try {
    if (navigator.storage && navigator.storage.estimate) {
      var est = await navigator.storage.estimate();
      add(G, '存储配额', (est.quota / 1024 / 1024 / 1024).toFixed(1) + ' GB', 'info', '配额大小反映磁盘可用空间');
    }
  } catch (e) { }

  /* ---------- 权限默认值 ---------- */
  G = '权限默认值';
  var names = ['geolocation', 'notifications', 'camera', 'microphone'];
  for (var n = 0; n < names.length; n++) {
    try {
      var st = await navigator.permissions.query({ name: names[n] });
      add(G, names[n], st.state, st.state === 'denied' ? 'ok' : 'info', 'denied 表示默认拒绝');
    } catch (e) {
      add(G, names[n], '不支持查询', 'info');
    }
  }

  return { items: items };
}
