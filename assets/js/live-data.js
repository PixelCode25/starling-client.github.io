(function () {
  var REPO = 'starling-client/starling';
  var API = 'https://api.github.com/repos/' + REPO;
  var ABIS = ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86'];
  var RECENT = 8;
  var NAMED = 4;
  var SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  var LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
              'September', 'October', 'November', 'December'];

  function thousands(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function mb(bytes) {
    return Math.round(bytes / 1000000) + ' mb';
  }

  function released(stamp) {
    var d = new Date(stamp);
    return d.getUTCDate() + ' ' + SHORT[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  function readOn() {
    var d = new Date();
    return d.getUTCDate() + ' ' + LONG[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  function json(url) {
    return fetch(url, { headers: { Accept: 'application/vnd.github+json' } }).then(function (r) {
      if (!r.ok) throw new Error('github ' + r.status);
      return r.json();
    });
  }

  function text(el, value) {
    if (el) el.textContent = value;
  }

  function abiOf(name) {
    for (var i = 0; i < ABIS.length; i++) {
      if (name.slice(-(ABIS[i].length + 5)) === '-' + ABIS[i] + '.apk') return ABIS[i];
    }
    return null;
  }

  function setDownloads(releases) {
    var published = releases.filter(function (r) { return !r.draft; });
    if (!published.length) return;
    var latest = published[0];
    var version = latest.tag_name.replace(/^v/, '');
    var date = released(latest.published_at || latest.created_at);
    var files = {};
    latest.assets.forEach(function (a) {
      var abi = abiOf(a.name);
      if (abi) files[abi] = a;
    });
    var complete = ABIS.every(function (abi) { return files[abi]; });
    var total = 0;
    var recent = published.slice(0, RECENT);
    recent.forEach(function (r) {
      r.assets.forEach(function (a) { total += a.download_count || 0; });
    });

    var meta = document.querySelector('.hmeta');
    if (meta) {
      meta.innerHTML = 'android 8.0 and up &middot; about 2 gb free<br>' + thousands(total) +
        ' downloads &middot; ' + ABIS.length + ' abis<br>v' + version + ' &middot; ' + date;
    }
    text(document.querySelector('.rVer'), 'v' + version);
    var sub = document.querySelector('.hacts .bsub');
    if (sub && files['arm64-v8a']) sub.textContent = ' ' + version + ' \u00b7 ' + mb(files['arm64-v8a'].size);
    var link = document.querySelector('.relnote a');
    if (link) {
      link.setAttribute('href', 'https://github.com/' + REPO + '/releases/tag/v' + version);
      link.textContent = 'what is new in ' + version;
    }

    if (complete) {
      Array.prototype.forEach.call(document.querySelectorAll('.rows .row'), function (row) {
        var file = files[row.getAttribute('data-abi')];
        if (!file) return;
        row.setAttribute('href', file.browser_download_url);
        text(row.querySelector('.sz'), mb(file.size));
      });
      var strip = document.querySelectorAll('.strip .rv');
      if (strip[0]) {
        var value = strip[0].querySelector('.v');
        if (value) {
          value.setAttribute('data-count', total);
          value.textContent = thousands(total);
        }
        text(strip[0].querySelector('.l'), 'downloads, across the last ' + recent.length + ' releases');
      }
      if (strip[1]) {
        var abis = strip[1].querySelector('.v');
        if (abis) {
          abis.setAttribute('data-count', ABIS.length);
          abis.textContent = String(ABIS.length);
        }
      }
    }
  }

  function setLanguages(counts) {
    var names = Object.keys(counts);
    var total = 0;
    names.forEach(function (name) { total += counts[name]; });
    if (!total) return;
    names.sort(function (a, b) { return counts[b] - counts[a]; });
    var rows = names.slice(0, NAMED).map(function (name) {
      return { name: name, bytes: counts[name], pct: (counts[name] * 100 / total).toFixed(1) };
    });
    var rest = names.slice(NAMED);
    if (rest.length) {
      var other = 0;
      rest.forEach(function (name) { other += counts[name]; });
      rows.push({ name: rest.length + ' other languages', bytes: other,
                  pct: (other * 100 / total).toFixed(1) });
    }

    var bar = document.querySelectorAll('.langbar span');
    var legend = document.querySelectorAll('.legend > div');
    rows.forEach(function (row, i) {
      if (bar[i]) bar[i].style.flex = row.bytes + ' 1 0';
      if (!legend[i]) return;
      text(legend[i].querySelector('.n'), row.name);
      text(legend[i].querySelector('.p'), row.pct + '%');
    });

    var caption = document.querySelector('.langcap');
    if (caption) {
      caption.innerHTML = 'Percentages of the ' + thousands(total) +
        ' bytes GitHub attributes to a language in <code>' + REPO +
        '</code>, read from its languages endpoint on ' + readOn() + '.';
    }
  }

  function quietly(run, url) {
    try {
      json(url).then(run).catch(function () {});
    } catch (e) {}
  }

  quietly(setDownloads, API + '/releases?per_page=100');
  quietly(setLanguages, API + '/languages');
})();
