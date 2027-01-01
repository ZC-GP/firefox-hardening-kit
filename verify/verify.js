(function () {
  'use strict';

  var LABEL = { ok: '已归一', off: '已关闭', warn: '需注意', info: '参考' };

  function render(items) {
    var counts = { ok: 0, off: 0, warn: 0, info: 0 };
    var host = document.getElementById('groups');
    host.textContent = '';

    var sec = null;
    var lastGroup = '';
    items.forEach(function (it) {
      counts[it.v]++;
      if (it.g !== lastGroup) {
        lastGroup = it.g;
        sec = document.createElement('section');
        sec.className = 'group';
        var h = document.createElement('h2');
        h.textContent = it.g;
        sec.appendChild(h);
        host.appendChild(sec);
      }

      var row = document.createElement('div');
      row.className = 'row';

      var nm = document.createElement('span');
      nm.className = 'name';
      nm.textContent = it.name;

      var val = document.createElement('span');
      val.className = 'val';
      val.textContent = it.value;
      if (it.note) {
        var note = document.createElement('span');
        note.className = 'note';
        note.textContent = it.note;
        val.appendChild(note);
      }

      var bd = document.createElement('span');
      bd.className = 'badge v-' + it.v;
      bd.textContent = LABEL[it.v];

      row.appendChild(nm);
      row.appendChild(val);
      row.appendChild(bd);
      sec.appendChild(row);
    });

    document.getElementById('n-ok').textContent = counts.ok;
    document.getElementById('n-off').textContent = counts.off;
    document.getElementById('n-warn').textContent = counts.warn;
    document.getElementById('n-info').textContent = counts.info;

    var hint = document.getElementById('hint');
    if (counts.warn === 0) {
      hint.textContent = '未发现明显可识别项。注意本页测不到 TLS 指纹、HTTP/2 帧特征与 IP。';
    } else {
      hint.textContent = '有 ' + counts.warn + ' 项需注意，见下方橙色标记。';
    }
  }

  function main() {
    var hint = document.getElementById('hint');
    hint.textContent = '检测中…';
    document.getElementById('groups').textContent = '';

    probeCore().then(function (res) {
      render(res.items);
    }).catch(function (e) {
      hint.textContent = '检测出错：' + e.message;
    });
  }

  window.addEventListener('error', function (e) {
    var h = document.getElementById('hint');
    if (h) h.textContent = '脚本错误：' + e.message + ' @ 行 ' + e.lineno;
  });

  document.getElementById('rerun').addEventListener('click', main);
  main();
})();
