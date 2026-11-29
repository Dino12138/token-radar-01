// Chain and category comparison for the Token Radar dashboard.
//
// This view answers a question the ranked board cannot: where does the
// implied value sit, by chain and by category? It reads the same
// window.RADAR dataset the board uses (one script, no fetch, no network)
// and aggregates it in the browser, so nothing here can drift from the
// board: the totals below are sums of the very rows the board ranks.
//
// Two groupings are offered. By chain: every protocol is counted once,
// under its first listed chain, so a multi-chain protocol's TVL and
// implied value are never double-counted. By category: protocols with no
// category in the snapshot are gathered under one "Uncategorised" group
// rather than dropped, so the group totals still add up to the board.
//
// Each group shows how many protocols it holds, the summed TVL and
// summed implied value, the median implied value of its protocols, the
// group leader (highest implied value), and the mean 7-day change. The
// tables sort on any column. Below them, the biggest 7-day gainers and
// losers, and the share of total implied value the top ten protocols
// hold, give the concentration picture at a glance.
//
// The file is self-contained: it needs only window.RADAR and a container
// element with id "compare". It does not touch the board, the filters or
// the detail drawer, and it recomputes nothing the model already wrote.
(function () {
  'use strict';

  var RADAR = window.RADAR;
  var host = document.getElementById('compare');
  if (!RADAR || !RADAR.rows || RADAR.rows.length === 0 || !host) return;

  var rows = RADAR.rows;

  // ---------------------------------------------------------- formatting

  // A dollar amount shortened to one decimal place at each scale, so a
  // table column stays readable: $285.9M, $1.2B, $45.0K, $812.
  function asMoney(v) {
    if (v === null || v === undefined || typeof v !== 'number' || !isFinite(v)) return 'n/a';
    var sign = v < 0 ? '-' : '';
    var a = Math.abs(v);
    if (a >= 1e9) return sign + '$' + (a / 1e9).toFixed(1) + 'B';
    if (a >= 1e6) return sign + '$' + (a / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return sign + '$' + (a / 1e3).toFixed(1) + 'K';
    return sign + '$' + Math.round(a);
  }

  // A percentage with a sign and one decimal place, or n/a when missing.
  function asPct(v) {
    if (v === null || v === undefined || typeof v !== 'number' || !isFinite(v)) return 'n/a';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }

  // A whole number with thousands separators, for counts and ranks.
  function asCount(v) {
    if (v === null || v === undefined || typeof v !== 'number' || !isFinite(v)) return 'n/a';
    return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // An age in days as a short human span: 2.4y, 210d, or unknown.
  function asAge(days) {
    if (days === null || days === undefined || typeof days !== 'number' || !isFinite(days)) return 'unknown';
    if (days < 0) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.round(days) + 'd';
  }

  // ---------------------------------------------------------- grouping

  // The chain a protocol is counted under: its first listed chain. A
  // protocol with no chains at all is counted under "Unknown chain".
  function primaryChain(row) {
    if (row.chains && row.chains.length > 0 && row.chains[0]) return row.chains[0];
    return 'Unknown chain';
  }

  // The category a protocol is counted under, or one shared bucket for
  // the protocols the snapshot leaves uncategorised.
  function groupCategory(row) {
    if (row.category && typeof row.category === 'string' && row.category.length > 0) return row.category;
    return 'Uncategorised';
  }

  // The middle value of a list of numbers, or null for an empty list.
  function medianOf(values) {
    if (!values || values.length === 0) return null;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) return sorted[mid];
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  // The mean of a list of numbers, skipping nulls, or null when none.
  function meanOf(values) {
    var sum = 0;
    var n = 0;
    for (var i = 0; i < values.length; i++) {
      var v = values[i];
      if (v === null || v === undefined || typeof v !== 'number' || !isFinite(v)) continue;
      sum += v;
      n++;
    }
    if (n === 0) return null;
    return sum / n;
  }

  // One group's summary: how many protocols, the summed TVL and implied
  // value, the median implied value, the group leader, the mean 7-day
  // change, and how many of the group's protocols are on the watchlist.
  function summarizeGroup(name, members, watchlist) {
    var tvl = 0;
    var implied = 0;
    var impliedList = [];
    var changes = [];
    var leader = null;
    var onWatch = 0;
    for (var i = 0; i < members.length; i++) {
      var r = members[i];
      tvl += r.tvl_usd || 0;
      implied += r.implied_value_usd || 0;
      impliedList.push(r.implied_value_usd || 0);
      if (r.change_7d !== null && r.change_7d !== undefined) changes.push(r.change_7d);
      if (!leader || (r.implied_value_usd || 0) > (leader.implied_value_usd || 0)) leader = r;
      if (watchlist && watchlist.indexOf(r.slug) !== -1) onWatch++;
    }
    return {
      name: name,
      count: members.length,
      tvl: tvl,
      implied: implied,
      medianImplied: medianOf(impliedList),
      leader: leader ? leader.name : 'n/a',
      leaderSlug: leader ? leader.slug : '',
      leaderImplied: leader ? leader.implied_value_usd : null,
      meanChange: meanOf(changes),
      watchlistCount: onWatch,
    };
  }

  // Split the board rows into groups by a key function and summarise
  // each group. Groups come back sorted by summed implied value, best
  // first, which is also the table's default order.
  function groupRows(keyFn) {
    var buckets = {};
    var watchlist = RADAR.watchlist || null;
    for (var i = 0; i < rows.length; i++) {
      var key = keyFn(rows[i]);
      if (!buckets[key]) buckets[key] = [];
      buckets[key].push(rows[i]);
    }
    var groups = Object.keys(buckets).map(function (key) {
      return summarizeGroup(key, buckets[key], watchlist);
    });
    groups.sort(function (a, b) { return b.implied - a.implied; });
    return groups;
  }

  var chainGroups = groupRows(primaryChain);
  var categoryGroups = groupRows(groupCategory);

  // ---------------------------------------------------------- sorting

  // The columns a group table can sort on, with the label shown in the
  // header and a function that reads the value out of a group.
  var COLUMNS = [
    { key: 'name', label: 'Name', value: function (g) { return g.name; } },
    { key: 'count', label: 'Protocols', value: function (g) { return g.count; } },
    { key: 'tvl', label: 'Total TVL', value: function (g) { return g.tvl; } },
    { key: 'implied', label: 'Total implied', value: function (g) { return g.implied; } },
    { key: 'medianImplied', label: 'Median implied', value: function (g) { return g.medianImplied === null ? -1 : g.medianImplied; } },
    { key: 'leader', label: 'Leader', value: function (g) { return g.leader; } },
    { key: 'meanChange', label: 'Mean 7d', value: function (g) { return g.meanChange === null ? -999 : g.meanChange; } },
    { key: 'watchlistCount', label: 'Watchlist', value: function (g) { return g.watchlistCount; } },
  ];

  // Sort a copy of a group list by one column. Text sorts alphabetically,
  // numbers numerically; the direction flips on a second click.
  function sortGroups(groups, key, dir) {
    var col = null;
    for (var i = 0; i < COLUMNS.length; i++) {
      if (COLUMNS[i].key === key) { col = COLUMNS[i]; break; }
    }
    if (!col) return groups.slice();
    var copy = groups.slice();
    copy.sort(function (a, b) {
      var va = col.value(a);
      var vb = col.value(b);
      var cmp = 0;
      if (typeof va === 'string' && typeof vb === 'string') cmp = va < vb ? -1 : va > vb ? 1 : 0;
      else cmp = va - vb;
      return dir * cmp;
    });
    return copy;
  }

  // ---------------------------------------------------------- building nodes

  // Make an element with a class and optional text, the small helper
  // this file builds all of its tables and lists with.
  function mk(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== null && text !== undefined) node.textContent = text;
    return node;
  }

  // A table cell holding text, optionally numeric (right-aligned by the
  // .num class) or tinted for a positive or negative change.
  function cell(text, numeric, tone) {
    var cls = numeric ? 'num' : '';
    if (tone === 'up') cls += (cls ? ' ' : '') + 'pos';
    if (tone === 'down') cls += (cls ? ' ' : '') + 'neg';
    return mk('td', cls || null, text);
  }

  // A header cell whose label is a button: clicking it sorts the table
  // by that column, flipping direction when it is already sorted.
  function headCell(col, currentKey, currentDir, onSort) {
    var th = document.createElement('th');
    var btn = document.createElement('button');
    btn.type = 'button';
    var arrow = '';
    if (col.key === currentKey) arrow = currentDir === -1 ? ' ▼' : ' ▲';
    btn.textContent = col.label + arrow;
    btn.setAttribute('aria-sort', col.key === currentKey ? (currentDir === -1 ? 'descending' : 'ascending') : 'none');
    btn.addEventListener('click', function () {
      var nextDir = col.key === currentKey ? -currentDir : (col.key === 'name' || col.key === 'leader' ? 1 : -1);
      onSort(col.key, nextDir);
    });
    th.appendChild(btn);
    return th;
  }

  // One row of a group table: name, count, TVL, implied, median, leader,
  // mean change (tinted) and watchlist count.
  function groupRow(g) {
    var tr = document.createElement('tr');
    var nameCell = document.createElement('td');
    var nameWrap = mk('span', 'name');
    nameWrap.appendChild(mk('b', null, g.name));
    nameWrap.appendChild(mk('span', 'sub', g.count === 1 ? '1 protocol' : g.count + ' protocols'));
    nameCell.appendChild(nameWrap);
    tr.appendChild(nameCell);
    tr.appendChild(cell(asCount(g.count), true, null));
    tr.appendChild(cell(asMoney(g.tvl), true, null));
    tr.appendChild(cell(asMoney(g.implied), true, null));
    tr.appendChild(cell(asMoney(g.medianImplied), true, null));
    var leaderCell = document.createElement('td');
    leaderCell.appendChild(mk('span', null, g.leader));
    if (g.leaderImplied !== null) {
      leaderCell.appendChild(mk('span', 'sub', ' ' + asMoney(g.leaderImplied)));
    }
    tr.appendChild(leaderCell);
    var tone = g.meanChange === null ? null : (g.meanChange > 0 ? 'up' : g.meanChange < 0 ? 'down' : null);
    tr.appendChild(cell(asPct(g.meanChange), true, tone));
    tr.appendChild(cell(asCount(g.watchlistCount), true, null));
    return tr;
  }

  // A whole group table: header row with sort buttons, one row per
  // group, and a footer row with the column totals.
  function groupTable(groups, sortKey, sortDir, onSort) {
    var wrap = mk('div', 'table-wrap');
    var table = document.createElement('table');
    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    for (var i = 0; i < COLUMNS.length; i++) {
      headRow.appendChild(headCell(COLUMNS[i], sortKey, sortDir, onSort));
    }
    thead.appendChild(headRow);
    table.appendChild(thead);
    var tbody = document.createElement('tbody');
    var ordered = sortGroups(groups, sortKey, sortDir);
    for (var j = 0; j < ordered.length; j++) {
      tbody.appendChild(groupRow(ordered[j]));
    }
    table.appendChild(tbody);
    var tfoot = document.createElement('tfoot');
    var footRow = document.createElement('tr');
    var totalTvl = 0;
    var totalImplied = 0;
    var totalCount = 0;
    var totalWatch = 0;
    for (var k = 0; k < groups.length; k++) {
      totalTvl += groups[k].tvl;
      totalImplied += groups[k].implied;
      totalCount += groups[k].count;
      totalWatch += groups[k].watchlistCount;
    }
    footRow.appendChild(mk('td', null, 'Total'));
    footRow.appendChild(cell(asCount(totalCount), true, null));
    footRow.appendChild(cell(asMoney(totalTvl), true, null));
    footRow.appendChild(cell(asMoney(totalImplied), true, null));
    footRow.appendChild(cell('—', true, null));
    footRow.appendChild(mk('td', null, ''));
    footRow.appendChild(cell('—', true, null));
    footRow.appendChild(cell(asCount(totalWatch), true, null));
    tfoot.appendChild(footRow);
    table.appendChild(tfoot);
    wrap.appendChild(table);
    return wrap;
  }

  // ---------------------------------------------------------- movers and concentration

  // The protocols with the largest and smallest 7-day changes, as a
  // short list of names with their change and implied value.
  function moversList(which) {
    var withChange = rows.filter(function (r) {
      return r.change_7d !== null && r.change_7d !== undefined && isFinite(r.change_7d);
    });
    withChange.sort(function (a, b) {
      return which === 'up' ? b.change_7d - a.change_7d : a.change_7d - b.change_7d;
    });
    var top = withChange.slice(0, 5);
    var list = document.createElement('ol');
    list.className = 'steps';
    for (var i = 0; i < top.length; i++) {
      var r = top[i];
      var li = document.createElement('li');
      var head = mk('b', null, '#' + r.rank + ' ' + r.name);
      li.appendChild(head);
      var tone = r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : null;
      var changeSpan = mk('span', tone || null, ' ' + asPct(r.change_7d));
      li.appendChild(changeSpan);
      li.appendChild(mk('span', 'cost', ' · implied ' + asMoney(r.implied_value_usd) + ' · TVL ' + asMoney(r.tvl_usd)));
      list.appendChild(li);
    }
    return list;
  }

  // What share of the board's total implied value the top ten protocols
  // hold, and the same share for the top protocol alone: the
  // concentration picture in two numbers.
  function concentrationNote() {
    var total = 0;
    for (var i = 0; i < rows.length; i++) total += rows[i].implied_value_usd || 0;
    if (total <= 0) return null;
    var sorted = rows.slice().sort(function (a, b) {
      return (b.implied_value_usd || 0) - (a.implied_value_usd || 0);
    });
    var topTen = 0;
    for (var j = 0; j < Math.min(10, sorted.length); j++) topTen += sorted[j].implied_value_usd || 0;
    var topOne = sorted.length > 0 ? (sorted[0].implied_value_usd || 0) : 0;
    var p = document.createElement('p');
    p.appendChild(document.createTextNode('The top ten protocols hold '));
    p.appendChild(mk('b', null, (100 * topTen / total).toFixed(1) + '%'));
    p.appendChild(document.createTextNode(' of the board\u2019s ' + asMoney(total) + ' total implied value; the leader alone, '));
    p.appendChild(mk('b', null, sorted.length > 0 ? sorted[0].name : 'n/a'));
    p.appendChild(document.createTextNode(', holds '));
    p.appendChild(mk('b', null, (100 * topOne / total).toFixed(1) + '%'));
    p.appendChild(document.createTextNode('.'));
    return p;
  }

  // ---------------------------------------------------------- the section

  // The view state: which grouping is shown, and the table's sort.
  var view = { mode: 'chain', sortKey: 'implied', sortDir: -1 };

  // Render the whole comparison section into the host element: a heading,
  // a short explainer, the mode toggle, the group table, the movers and
  // the concentration note. Re-rendered from scratch on every toggle or
  // sort, so the section always reflects the current state.
  function render() {
    host.textContent = '';
    var shell = mk('div', 'shell');
    var panel = mk('section', 'panel');
    var head = mk('div', 'model');
    head.appendChild(mk('h2', null, 'Where the value sits: chains and categories'));
    var explainer = mk('p', null,
      'The same 200 rows the board ranks, added up by chain and by category. ' +
      'Each protocol counts once, under its first chain, so no TVL is double-counted. ' +
      'Click any column header to sort; the totals row always shows the whole board.');
    head.appendChild(explainer);
    panel.appendChild(head);

    var tabs = mk('div', 'tabs');
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Group the board by');
    var chainBtn = mk('button', null, 'By chain');
    chainBtn.type = 'button';
    chainBtn.setAttribute('aria-pressed', view.mode === 'chain' ? 'true' : 'false');
    chainBtn.addEventListener('click', function () {
      view.mode = 'chain';
      view.sortKey = 'implied';
      view.sortDir = -1;
      render();
    });
    var catBtn = mk('button', null, 'By category');
    catBtn.type = 'button';
    catBtn.setAttribute('aria-pressed', view.mode === 'category' ? 'true' : 'false');
    catBtn.addEventListener('click', function () {
      view.mode = 'category';
      view.sortKey = 'implied';
      view.sortDir = -1;
      render();
    });
    tabs.appendChild(chainBtn);
    tabs.appendChild(catBtn);
    var tabWrap = mk('div', 'controls');
    tabWrap.appendChild(tabs);
    var countNote = mk('span', 'count',
      view.mode === 'chain'
        ? chainGroups.length + ' chains · ' + rows.length + ' protocols'
        : categoryGroups.length + ' categories · ' + rows.length + ' protocols');
    tabWrap.appendChild(countNote);
    panel.appendChild(tabWrap);

    var groups = view.mode === 'chain' ? chainGroups : categoryGroups;
    panel.appendChild(groupTable(groups, view.sortKey, view.sortDir, function (key, dir) {
      view.sortKey = key;
      view.sortDir = dir;
      render();
    }));

    var movers = mk('div', 'model');
    movers.appendChild(mk('h3', null, 'Biggest 7-day movers'));
    var gainHead = mk('h3', null, 'Gainers');
    movers.appendChild(gainHead);
    movers.appendChild(moversList('up'));
    movers.appendChild(mk('h3', null, 'Losers'));
    movers.appendChild(moversList('down'));
    var note = concentrationNote();
    if (note) {
      movers.appendChild(mk('h3', null, 'Concentration'));
      movers.appendChild(note);
    }
    panel.appendChild(movers);
    shell.appendChild(panel);
    host.appendChild(shell);
  }

  render();
})();
