/* 弹窗逻辑：优先在当前页面主世界执行 probeCore()，失败则回退到扩展环境。
   probeCore 定义在 probe-core.js（与整页自检共用同一份探针）。 */
var LABEL = { ok: '已归一', off: '已关闭', warn: '需注意', info: '参考' };

function render(res, mode) {
  var counts = { ok: 0, off: 0, warn: 0, info: 0 };
  var list = document.getElementById('list');
  list.textContent = '';

  var lastGroup = '';
  res.items.forEach(function (it) {
    if (mode !== 'page' && it.name === '窗口内尺寸') return;
    counts[it.v]++;
    if (it.g !== lastGroup) {
      lastGroup = it.g;
      var gh = document.createElement('div');
      gh.className = 'grp';
      gh.textContent = it.g;
      list.appendChild(gh);
    }
    var row = document.createElement('div');
    row.className = 'row';

    var nm = document.createElement('span');
    nm.className = 'name';
    nm.textContent = it.name;

    var bd = document.createElement('span');
    bd.className = 'badge v-' + it.v;
    bd.textContent = LABEL[it.v];

    var val = document.createElement('span');
    val.className = 'val';
    val.textContent = it.value;
    val.title = it.note ? it.value + '\n' + it.note : it.value;

    row.appendChild(nm);
    row.appendChild(bd);
    row.appendChild(val);
    list.appendChild(row);
  });

  document.getElementById('n-ok').textContent = counts.ok;
  document.getElementById('n-off').textContent = counts.off;
  document.getElementById('n-warn').textContent = counts.warn;
  document.getElementById('n-info').textContent = counts.info;

  document.getElementById('ctx').textContent = mode === 'page' ? '当前页面' : '扩展环境';
  var hint = document.getElementById('hint');
  if (mode !== 'page') {
    hint.textContent = '该页面不允许注入，结果来自扩展环境（同一 profile，数值等价）。';
  } else if (counts.warn === 0) {
    hint.textContent = '未发现明显可识别项。IP / TLS 指纹 / HTTP/2 特征本页测不到。';
  } else {
    hint.textContent = '有 ' + counts.warn + ' 项需注意，见下方橙色标记。';
  }
}

async function run() {
  document.getElementById('hint').textContent = '正在读取当前页面…';
  document.getElementById('list').textContent = '';
  document.getElementById('ctx').textContent = '检测中';

  var res = null;
  var mode = 'page';
  try {
    var tabs = await browser.tabs.query({ active: true, currentWindow: true });
    var tab = tabs && tabs[0];
    if (tab && tab.id >= 0) {
      var out = await browser.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: probeCore
      });
      if (out && out[0] && out[0].result && out[0].result.items) res = out[0].result;
    }
  } catch (e) { res = null; }

  if (!res) {
    mode = 'extension';
    try { res = await probeCore(); } catch (e) {
      document.getElementById('hint').textContent = '检测失败：' + e.message;
      return;
    }
  }
  render(res, mode);
}

document.getElementById('again').addEventListener('click', run);
run();
