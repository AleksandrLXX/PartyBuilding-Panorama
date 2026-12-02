(() => {
  "use strict";
  const D = window.DASHBOARD_DATA,
    $ = (s) => document.querySelector(s),
    $$ = (s) => [...document.querySelectorAll(s)];
  const fmt = (n) => Number(n).toLocaleString("en-US"),
    sum = (a, k = "value") => a.reduce((s, x) => s + x[k], 0);
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const colors = ["#ffd34f", "#ff9664", "#e65a25", "#ffb62e"];
  const icons = {
    org: '<path d="M12 3v5M4 16v-5h16v5M12 11v5"/><rect x="8" y="2" width="8" height="6" rx="1"/><rect x="1" y="16" width="6" height="6" rx="1"/><rect x="9" y="16" width="6" height="6" rx="1"/><rect x="17" y="16" width="6" height="6" rx="1"/>',
    building:
      '<path d="M4 22V5l8-3 8 3v17M2 22h20M8 7h1m6 0h1M8 11h1m6 0h1M8 15h1m6 0h1M10 22v-4h4v4"/>',
    flag: '<path d="M5 22V3m0 1c6-5 8 5 15 0v11c-7 5-9-5-15 0"/>',
    people:
      '<circle cx="12" cy="7" r="3"/><path d="M6 22v-5a6 6 0 0112 0v5M3 5a3 3 0 010 6m18-6a3 3 0 000 6M1 21v-5a4 4 0 013-4m19 9v-5a4 4 0 00-3-4"/>',
    shield: '<path d="M12 2l9 4v6c0 6-9 10-9 10S3 18 3 12V6zM8 12l3 3 5-6"/>',
    union:
      '<circle cx="12" cy="6" r="3"/><path d="M5 21v-5a7 7 0 0114 0v5M12 13v8M4 9l-2 5m18-5l2 5"/>',
    youth: '<path d="M12 2l3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1z"/>',
    heart:
      '<path d="M12 21S1 14 1 7a6 6 0 0111-3A6 6 0 0123 7c0 7-11 14-11 14z"/>',
  };
  const icon = (k, cls = "") =>
    `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[k] || icons.org}</svg>`;
  const groupData = [
    ["统战组织", "同心聚力", "people"],
    ["工会", "服务职工", "union"],
    ["团委", "青春建功", "youth"],
    ["妇工委", "巾帼力量", "heart"],
  ];
  let selected = "all",
    focused = "branch",
    view = "overview",
    sorted = true,
    tour = null,
    geo = null;
  const unit = (id) => D.units.find((x) => x.id === id),
    active = () => (selected === "all" ? D.units : [unit(selected)]);
  function fit() {
    if (innerWidth <= 850) return;
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    Object.assign($("#stage").style, {
      transform: `scale(${s})`,
      left: `${(innerWidth - 1920 * s) / 2}px`,
      top: `${(innerHeight - 1080 * s) / 2}px`,
    });
  }
  function clock() {
    const d = new Date();
    $("#clock").textContent = d.toLocaleTimeString("zh-CN", {
      timeZone: "Asia/Shanghai",
      hour12: false,
    });
    $("#date").textContent = d.toLocaleDateString("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "long",
    });
  }
  function tooltip(e, text) {
    const el = $("#tooltip");
    el.textContent = text;
    el.style.display = "block";
    el.style.left =
      Math.min(e.clientX + 15, innerWidth - el.offsetWidth - 15) + "px";
    el.style.top =
      Math.min(e.clientY + 15, innerHeight - el.offsetHeight - 15) + "px";
  }
  document.addEventListener("pointerover", (e) => {
    const t = e.target.closest("[data-tip]");
    if (t) tooltip(e, t.dataset.tip);
  });
  document.addEventListener("pointermove", (e) => {
    const t = e.target.closest("[data-tip]");
    if (t) tooltip(e, t.dataset.tip);
  });
  document.addEventListener("pointerout", (e) => {
    if (e.target.closest("[data-tip]")) $("#tooltip").style.display = "none";
  });
  function toast(s) {
    $("#toast").textContent = s;
    $("#toast").style.display = "block";
    clearTimeout(toast.t);
    toast.t = setTimeout(() => ($("#toast").style.display = "none"), 3000);
  }
  function modal(title, html) {
    $("#modalTitle").textContent = title;
    $("#modalBody").innerHTML = html;
    if (!$("#modal").open) $("#modal").showModal();
  }
  function selectUnit(id) {
    if (id !== "all" && !unit(id)) return;
    selected = id;
    if (id !== "all") focused = id;
    $("#unitSelect").value = id;
    render();
  }
  function renderKpis() {
    const a = active();
    const list = [
      ["党委", "party", "org", "个"],
      ["党总支", "general", "building", "个"],
      ["党支部", "branches", "flag", "个"],
      ["党员", "members", "people", "人"],
      ["党委委员", "committee", "people", "人"],
      ["纪委委员", "discipline", "shield", "人"],
    ];
    $("#kpis").innerHTML = list
      .map(
        ([name, k, i, u]) =>
          `<div class="kpi" data-tip="${selected === "all" ? "9家单位明细合计" : "所选单位数据"} · ${name} ${fmt(sum(a, k))}${u}"><div class="kpi-icon">${icon(i)}</div><div><div class="kpi-label">${name}</div><div class="kpi-number">${fmt(sum(a, k))}<small>${u}</small></div></div></div>`,
      )
      .join("");
  }
  function renderCommittee() {
    const a = active();
    $("#committeeScope").textContent =
      selected === "all" ? "9家单位 · 明细口径" : "当前单位";
    $("#committeeTable").innerHTML =
      '<div class="table-row header"><span>单位</span><span>成立时间</span><span>党委</span><span>纪委</span></div>' +
      a
        .map(
          (u) =>
            `<div class="table-row unit ${selected === u.id ? "selected" : ""}" tabindex="0" role="button" data-unit="${u.id}" data-tip="${esc(u.full)}\n党委成立时间 ${u.established}${u.rawDate ? "（按原表保留，月份待确认）" : ""}\n党委委员 ${u.committee}人 · 纪委委员 ${u.discipline}人"><span>${u.name}</span><span class="${u.rawDate ? "date-ambiguous" : ""}">${u.established}${u.rawDate ? "*" : ""}</span><span><em>${u.committee}</em></span><span><em>${u.discipline}</em></span></div>`,
        )
        .join("");
  }
  function renderGeneral() {
    const a = active();
    $("#generalChart").innerHTML = a
      .map(
        (u) =>
          `<div class="mini-column ${u.id === selected ? "selected" : ""}" role="button" tabindex="0" data-unit="${u.id}" data-tip="${u.name} · 党总支 ${u.general}个"><b>${u.general}</b><div class="bar" style="height:${(u.general / 3) * 64}px"></div><span>${u.name === "分院机关" ? "机关" : u.name === "文献中心" ? "文献" : u.name === "亚热带所" ? "亚热带" : u.name === "水生态所" ? "水生态" : u.name}</span></div>`,
      )
      .join("");
  }
  function donut(data, label) {
    const total = sum(data),
      r = 46,
      c = 2 * Math.PI * r;
    let offset = 0;
    return `<div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="${label}，合计${total}"><circle cx="60" cy="60" r="55" fill="none" stroke="#ffd48745" stroke-width=".6"/>${data
      .map((x, i) => {
        const len = (x.value / total) * c;
        const s = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${colors[i]}" stroke-width="10" stroke-dasharray="${Math.max(0, len - 3)} ${c}" stroke-dashoffset="${-offset}" data-tip="${x.name} ${fmt(x.value)} · ${((x.value / total) * 100).toFixed(1)}%"/>`;
        offset += len;
        return s;
      })
      .join(
        "",
      )}</svg><div class="donut-center"><b>${fmt(total)}</b><small>${label}</small></div></div><div class="legend">${data.map((x, i) => `<div class="legend-row" data-tip="${x.name} ${fmt(x.value)} · ${((x.value / total) * 100).toFixed(1)}%"><i style="background:${colors[i]}"></i><span>${x.name}</span><b>${fmt(x.value)}</b><em>${((x.value / total) * 100).toFixed(1)}%</em></div>`).join("")}</div>`;
  }
  function renderMembers() {
    const a = sorted
      ? [...D.units].sort((a, b) => b.members - a.members)
      : D.units;
    $("#memberChart").innerHTML = a
      .map(
        (u) =>
          `<div class="member-row ${selected === u.id ? "selected" : ""}" tabindex="0" role="button" data-unit="${u.id}" data-tip="${u.name} · 党员 ${u.members}人，占单位明细党员总数 ${((u.members / sum(D.units, "members")) * 100).toFixed(1)}%"><span class="name">${u.name}</span><div class="track"><div class="fill" style="width:${(u.members / 700) * 100}%"></div></div><b>${u.members}</b></div>`,
      )
      .join("");
  }
  function renderAge() {
    const W = 396,
      H = 136,
      bottom = 102,
      max = 500;
    $("#ageChart").innerHTML =
      `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="党员年龄分布：${D.age.map((x) => x.name + x.value + "人").join("、")}"><defs><linearGradient id="ageFill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffdb65"/><stop offset="1" stop-color="#f17619"/></linearGradient></defs>${[0, 250, 500].map((n) => `<path d="M28 ${bottom - (n / max) * 73}H390" stroke="#ffd48640" stroke-dasharray="3 5"/><text x="21" y="${bottom - (n / max) * 73 + 4}" text-anchor="end" fill="#ffd29c" font-size="9">${n}</text>`).join("")}${D.age
        .map((x, i) => {
          const xx = 44 + i * 60,
            h = (x.value / max) * 73;
          return `<g data-tip="${x.name} · ${x.value}人 · ${((x.value / 1660) * 100).toFixed(1)}%"><rect x="${xx}" y="${bottom - h}" width="27" height="${h}" fill="url(#ageFill)"/><path d="M${xx} ${bottom - h}h27" stroke="#fff4bc" stroke-width="2"/><text x="${xx + 13.5}" y="${bottom - h - 8}" text-anchor="middle" fill="#fff3ca" font-size="12">${x.value}</text><text x="${xx + 13.5}" y="123" text-anchor="middle" fill="#ffdfb2" font-size="10">${x.name}</text></g>`;
        })
        .join("")}</svg>`;
  }
  function point(lng, lat) {
    return [(lng - 114.22) * 2400 + 50, (30.65 - lat) * 2200];
  }
  function polyPath(coords) {
    return coords
      .map(
        (r) =>
          r
            .map((p, i) => {
              const [x, y] = point(...p);
              return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .join("") + "Z",
      )
      .join("");
  }
  function featurePath(f) {
    return f.geometry.type === "MultiPolygon"
      ? f.geometry.coordinates.map(polyPath).join("")
      : polyPath(f.geometry.coordinates);
  }
  function renderMap() {
    const paths = geo
      ? geo.features
          .filter((f) =>
            [420102, 420103, 420104, 420105, 420106, 420107, 420111].includes(
              f.properties.adcode,
            ),
          )
          .map((f) => {
            const d = featurePath(f),
              is = f.properties.adcode === 420106;
            return `<path d="${d}" transform="translate(0 12)" fill="${is ? "#b96406" : "none"}" stroke="#ffbb5850"/><path d="${d}" fill="${is ? "url(#wuchangFill)" : "none"}" stroke="${is ? "#fff0a1" : "#ffcd7160"}" stroke-width="${is ? 1.6 : 0.8}"/><path d="${d}" fill="url(#mapgrid)" opacity="${is ? 0.8 : 0.18}"/>`;
          })
          .join("")
      : "";
    const pins = D.units
      .filter((u) => u.point)
      .map((u, i) => {
        const [x, y] = point(...u.point),
          [lx, ly] = u.label,
          w = 98;
        return `<g class="map-pin ${focused === u.id ? "active" : ""}" data-pin="${u.id}" tabindex="0" role="button" aria-label="查看${u.name}" data-tip="${esc(u.name)} · ${u.members}名党员\n${esc(u.area)} · 位置示意"><path class="connector" d="M${x} ${y} L${lx + w / 2} ${ly + 15}"/><ellipse class="pin-wave" cx="${x}" cy="${y}" rx="8" ry="4" style="animation-delay:${i * 0.25}s"/><ellipse cx="${x}" cy="${y}" rx="9" ry="4" fill="#d3a46818" stroke="#cfa36a80"/><path d="M${x} ${y}v-18" stroke="#eac28a" stroke-width="1.5"/><circle class="pin-core" cx="${x}" cy="${y - 20}" r="4"/><rect class="label-box" x="${lx}" y="${ly}" width="${w}" height="29" rx="1"/><text class="pin-label" x="${lx + 10}" y="${ly + 19}">${u.name}</text><text x="${lx + w - 10}" y="${ly + 19}" text-anchor="end" fill="#fff1c1" font-size="12" font-family="Consolas">${u.members}</text></g>`;
      })
      .join("");
    $("#centerContent").innerHTML =
      `<div class="map-compass">N</div><button class="offsite" data-pin="subtropic"><b>◇ 亚热带所 <span style="color:#ddbc84">300人</span></b><span>长沙 · 异地单位</span></button><svg class="map-svg" viewBox="0 0 800 430" role="group" aria-label="武昌片区及邻近园区组织分布示意，长沙亚热带所另列"><defs><linearGradient id="wuchangFill" x1="0" y1="0" x2=".7" y2="1"><stop stop-color="#ffd66f"/><stop offset="1" stop-color="#ed8d19"/></linearGradient><radialGradient id="ground"><stop stop-color="#d49b5b" stop-opacity=".14"/><stop offset="1" stop-color="#ab783c" stop-opacity="0"/></radialGradient><pattern id="mapgrid" width="14" height="14" patternUnits="userSpaceOnUse"><path d="M14 0H0V14" fill="none" stroke="#fff2a4" stroke-width=".35"/></pattern><clipPath id="mapClip"><rect x="42" y="15" width="705" height="410" rx="10"/></clipPath></defs><ellipse cx="405" cy="340" rx="300" ry="80" fill="url(#ground)"/><ellipse cx="405" cy="340" rx="296" ry="73" fill="none" stroke="#bd8d4640" stroke-dasharray="2 8"/><ellipse cx="405" cy="342" rx="265" ry="60" fill="none" stroke="#bb8d4425"/><g clip-path="url(#mapClip)"><g class="map-base">${paths}</g><text x="315" y="137" fill="#fff0c2e0" font-size="29" letter-spacing="8" transform="rotate(-15 315 137)">武昌区</text><text x="580" y="313" fill="#ffcc9e80" font-size="19" letter-spacing="7">洪山区</text><text x="173" y="151" fill="#ffdaac99" font-size="14" letter-spacing="9" transform="rotate(-40 173 151)">长江</text><text x="540" y="66" fill="#ffe0b5aa" font-size="15" letter-spacing="5">东湖片区</text></g>${pins}<text x="54" y="418" fill="#ffce8e" font-size="9">行政区轮廓参考 · 园区点位仅示意，非测绘定位</text></svg>`;
  }
  function renderNetwork() {
    $("#centerContent").innerHTML =
      `<div class="network-view"><div class="network-root"><b>武汉分院系统单位</b><span>9家明细单位 · ${fmt(sum(D.units, "members"))}名党员</span></div><div class="network-grid">${D.units.map((u) => `<button class="network-node ${focused === u.id ? "active" : ""}" data-pin="${u.id}"><b>${u.name}</b><span>总支 <strong>${u.general}</strong>　支部 <strong>${u.branches}</strong>　党员 <strong>${u.members}</strong></span></button>`).join("")}</div></div>`;
  }
  function renderPortrait() {
    $("#centerContent").innerHTML =
      `<div class="portrait-view"><div class="portrait-heading"><strong>${fmt(sum(D.units, "members"))}</strong><span>单位明细党员合计 / 人<br>9家系统单位 · 与原表党员汇总一致</span></div><div class="portrait-cards"><button id="ageDetail"><b>1,660 <small style="font-size:14px">人</small></b><span>年龄专项统计人数<br>原表未说明覆盖范围</span></button><button id="jobDetail"><b>1,560 <small style="font-size:14px">人</small></b><span>在职岗位专项统计人数<br>各岗位占比依人数计算</span></button><button id="researchDetail"><b>51.3<small style="font-size:14px">%</small></b><span>科研岗位党员占比<br>800 / 1,560 人</span></button></div><p class="small-note" style="margin-top:24px">专项统计与单位党员总数口径不同；年龄、岗位图表保持系统专项口径，不随单位筛选。</p></div>`;
  }
  function renderCases() {
    $("#centerContent").innerHTML =
      '<div class="portrait-view"><div class="notice">附件尚未提供先进案例材料，待补充后展示。</div><p class="small-note">建议提供案例标题、所属单位、工作做法、取得成效及配图。</p></div>';
  }
  function renderGroups() {
    $("#centerContent").innerHTML =
      `<div class="group-view">${groupData.map(([name, sub, i]) => `<button data-group="${name}">${icon(i)}<b>${name}</b><span>${sub}</span><small>组织与活动数据待补充</small></button>`).join("")}</div>`;
  }
  function renderProfile() {
    const u = unit(focused);
    $("#profile").innerHTML =
      `<div class="profile-title"><b>${u.full}</b><span>${u.area}</span></div><div class="profile-data"><span>党委<b>${u.party}</b></span><span>总支<b>${u.general}</b></span><span>支部<b>${u.branches}</b></span><span>党员<b>${fmt(u.members)}</b></span><button data-detail="${u.id}">查看单位详情</button></div>`;
  }
  function renderCenter() {
    const labels = {
      home: ["REGIONAL ORGANIZATION NETWORK", "武昌片区 · 组织分布"],
      cases: ["ADVANCED PRACTICE", "先进案例"],
      overview: ["REGIONAL ORGANIZATION NETWORK", "武昌片区 · 组织分布"],
      network: ["PARTY ORGANIZATION NETWORK", "强基固本 · 组织网络"],
      members: ["PARTY MEMBER PORTRAIT", "凝心聚力 · 党员画像"],
      groups: ["UNITED FRONT & MASS ORGANIZATIONS", "同心同行 · 群团组织"],
    };
    $("#centerEyebrow").textContent = labels[view][0];
    $("#centerTitle").textContent = labels[view][1];
    $("#tourBtn").style.visibility = ["home", "overview", "network"].includes(
      view,
    )
      ? "visible"
      : "hidden";
    $("#mapCaption").style.visibility = ["overview", "home"].includes(view)
      ? "visible"
      : "hidden";
    ({
      home: renderMap,
      overview: renderMap,
      network: renderNetwork,
      members: renderPortrait,
      cases: renderCases,
      groups: renderGroups,
    })[view]();
    renderProfile();
  }
  function render() {
    renderKpis();
    renderCommittee();
    renderGeneral();
    renderMembers();
    renderCenter();
  }
  function showUnit(id) {
    const u = unit(id);
    modal(
      u.name + " · 组织画像",
      `<p>${esc(u.full)}</p><div class="unit-summary">${[
        ["党委", u.party],
        ["党总支", u.general],
        ["党支部", u.branches],
        ["党员", u.members],
      ]
        .map(([n, v]) => `<div><b>${fmt(v)}</b><span>${n}</span></div>`)
        .join(
          "",
        )}</div><table><tbody><tr><th>党委成立时间</th><td>${u.established}${u.rawDate ? "（原表数值，月份含义待确认）" : ""}</td></tr><tr><th>党委委员</th><td>${u.committee}人</td></tr><tr><th>纪委委员</th><td>${u.discipline}人</td></tr><tr><th>园区地址</th><td>${esc(u.address)}</td></tr></tbody></table><p class="small-note">地址参考单位官网；地图仅表示所选园区的概略方位，多园区单位不代表全部办公地点。${u.id === "ecology" ? "原表简称“水生态所”，按官网对应水工程生态研究所展示，简称对应关系待需求方确认。" : ""}</p><div class="modal-actions"><button class="action-btn" id="filterThis">筛选此单位</button><a href="${u.source}" target="_blank" rel="noopener noreferrer">官网地址来源</a></div>`,
    );
    $("#filterThis").onclick = () => {
      $("#modal").close();
      stopTour();
      selectUnit(id);
    };
  }
  function showGroup(name) {
    modal(
      name + " · 数据待补充",
      `<div class="notice">已根据需求保留“${name}”模块，当前附件未提供该模块的组织名册、人数或活动数据。</div><h3>建议补充字段</h3><table><tbody><tr><th>组织基本信息</th><td>所属单位、组织名称、成立时间、负责人</td></tr><tr><th>人员情况</th><td>成员人数、人员类别、统计日期</td></tr><tr><th>工作开展</th><td>活动名称、举办时间、参与人数、成果说明</td></tr></tbody></table><p class="small-note">本模块不使用演示数据。补齐数据后可扩展人数统计、单位分布和活动趋势。</p>`,
    );
  }
  const quality = [
    [
      "单位汇总与明细",
      "原表B13为10；明细B4:B12合计9。D13/E13为7/5，明细委员人数合计54/42，汇总行含义待确认。",
      "顶部指标采用9家单位明细加总。",
    ],
    [
      "党支部统计",
      "单位明细G4:G12合计125；分类B34:B36合计130，且B37也为130。",
      "顶部采用125；支部结构图单列分类统计130。",
    ],
    [
      "党员专项覆盖范围",
      "单位党员合计3270；年龄专项1660；在职岗位专项1560。原表未说明专项覆盖范围与统计时点。",
      "年龄、岗位图标明各自人数，不视为全体党员分布，不随单位筛选。",
    ],
    [
      "岗位占比不一致",
      "原表C27:C30比例合计101%，且与800/360/200/200的岗位人数不一致。",
      "可视化比例按人数合计1560重算，原始比例保留在核对表。",
    ],
  ];
  function showData() {
    modal(
      "数据来源与统计口径",
      `<div class="notice">数据来自附件《基本情况相关数据 -调整后20261120.xlsx》Sheet1。版本日期取自文件名，原表未明确统计截止日。本页面展示附件快照。</div><h3>4项待核对事项</h3><table><thead><tr><th style="width:18%">项目</th><th style="width:44%">原表情况</th><th>展示规则</th></tr></thead><tbody>${quality.map((r) => `<tr>${r.map((c, i) => `<${i ? "td" : "th"}>${c}</${i ? "td" : "th"}>`).join("")}</tr>`).join("")}</tbody></table><p class="small-note">* 原表C9/C11为数值2026.1，C12为2024.1，无法区分1月或10月，界面按原值显示并标*，不作推定。年龄分组沿用原表标签（仅统一连接符）；“35岁以下”和“60岁以上”等边界含义待确认。</p><h3>在职党员比例核对</h3><table><thead><tr><th>岗位</th><th>人数</th><th>原表比例</th><th>重算比例</th></tr></thead><tbody>${D.jobs.map((x) => `<tr><td>${x.name}</td><td>${x.value}</td><td>${(x.sourceRate * 100).toFixed(2)}%</td><td>${((x.value / sum(D.jobs)) * 100).toFixed(2)}%</td></tr>`).join("")}</tbody></table><h3>地图与缺失内容</h3><p>底图采用<a href="https://geo.datav.aliyun.com/areas_v3/bound/420100_full.json" target="_blank" rel="noopener noreferrer">武汉行政区轮廓参考</a>，突出武昌及邻近片区；点位为按官网地址整理的概略示意，不具备导航精度。多园区单位选取小洪山或磨山园区作为示意点。长沙亚热带所单独列出。</p><p>“水生态所”暂对应水利部中国科学院水工程生态研究所，待需求方确认。群团与统战、性别、学历、活动等未提供的数据均未编造。</p><div class="modal-actions"><button class="action-btn" id="showRaw">查看单位原始明细</button><button class="action-btn" id="exportData">导出当前数据</button><button class="action-btn" id="resetFilter">恢复全部单位</button></div>`,
    );
    $("#showRaw").onclick = showRaw;
    $("#exportData").onclick = exportData;
    $("#resetFilter").onclick = () => {
      stopTour();
      selectUnit("all");
      $("#modal").close();
      toast("已恢复全部单位");
    };
  }
  function showRaw() {
    modal(
      "单位数据 · 原始明细",
      `<div class="data-preview"><table><thead><tr><th>单位</th><th>党委</th><th>成立</th><th>党委委员</th><th>纪委委员</th><th>总支</th><th>支部</th><th>党员</th></tr></thead><tbody>${D.units.map((u) => `<tr>${["name", "party", "established", "committee", "discipline", "general", "branches", "members"].map((k) => `<td>${esc(u[k])}</td>`).join("")}</tr>`).join("")}<tr><th>明细合计</th><td>9</td><td>—</td><td>54</td><td>42</td><td>9</td><td>125</td><td>3270</td></tr><tr><th>原表汇总</th><td>10</td><td>2025.12</td><td>7</td><td>5</td><td>9</td><td>125</td><td>3270</td></tr></tbody></table></div><p class="small-note">上述数据为原表Sheet1 A3:H13。原表仅Sheet1包含数据，Sheet2、Sheet3为空。成立时间按原表保留。</p><div class="modal-actions"><button class="action-btn" id="exportData">导出当前数据</button><button class="action-btn" id="backData">返回口径说明</button></div>`,
    );
    $("#exportData").onclick = exportData;
    $("#backData").onclick = showData;
  }
  function exportData() {
    const blob = new Blob(
        [
          JSON.stringify(
            {
              ...D,
              notes: quality,
              geographicNote: "地图点位为概略示意，非测绘坐标",
            },
            null,
            2,
          ),
        ],
        { type: "application/json;charset=utf-8" },
      ),
      url = URL.createObjectURL(blob),
      a = document.createElement("a");
    a.href = url;
    a.download = "党建大屏数据_20261120.json";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("数据已导出");
  }
  function stopTour() {
    clearInterval(tour);
    tour = null;
    $("#tourBtn").classList.remove("active");
    $("#tourBtn").innerHTML = "<span>▷</span> 点位轮播";
  }
  function startTour() {
    if (tour) {
      stopTour();
      return;
    }
    selected = "all";
    $("#unitSelect").value = "all";
    render();
    let i = D.units.findIndex((u) => u.id === focused);
    tour = setInterval(() => {
      i = (i + 1) % D.units.length;
      focused = D.units[i].id;
      renderCenter();
    }, 5000);
    $("#tourBtn").classList.add("active");
    $("#tourBtn").innerHTML = "<span>Ⅱ</span> 暂停轮播";
  }
  $("#unitSelect").innerHTML +=
    '<optgroup label="系统单位">' +
    D.units.map((u) => `<option value="${u.id}">${u.name}</option>`).join("") +
    "</optgroup>";
  $("#unitSelect").onchange = (e) => {
    stopTour();
    selectUnit(e.target.value);
  };
  $("#groupButtons").innerHTML = groupData
    .map(
      ([n, s, i]) =>
        `<button class="group-btn" data-group="${n}">${icon(i, "group-icon")}<div><b>${n}</b><small>数据待补充</small></div></button>`,
    )
    .join("");
  $("#branchChart").innerHTML = donut(D.branches, "分类支部 / 个");
  $("#jobChart").innerHTML = donut(D.jobs, "在职党员 / 人");
  $("#sortBtn").onclick = () => {
    sorted = !sorted;
    $("#sortBtn").textContent = sorted ? "人数排序 ⇅" : "原表顺序 ⇅";
    renderMembers();
  };
  $("#dataBtn").onclick = showData;
  $("#qualityBtn").onclick = showData;
  $("#tourBtn").onclick = startTour;
  $("#closeModal").onclick = () => $("#modal").close();
  $("#modal").addEventListener("click", (e) => {
    if (e.target === $("#modal")) {
      const r = $("#modal").getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        $("#modal").close();
    }
  });
  $("#fullBtn").onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      toast("请使用浏览器F11进入全屏展示");
    }
  };
  document.addEventListener("fullscreenchange", () => {
    $("#fullBtn").title = document.fullscreenElement ? "退出全屏" : "进入全屏";
    $("#fullBtn").setAttribute("aria-label", $("#fullBtn").title);
  });
  $$(".nav-tabs button").forEach(
    (b) =>
      (b.onclick = () => {
        view = b.dataset.view;
        stopTour();
        $$(".nav-tabs button").forEach((x) => {
          x.classList.toggle("active", x === b);
          x.setAttribute("aria-pressed", String(x === b));
        });
        renderCenter();
      }),
  );
  document.addEventListener("click", (e) => {
    const u = e.target.closest("[data-unit]"),
      p = e.target.closest("[data-pin]"),
      d = e.target.closest("[data-detail]"),
      g = e.target.closest("[data-group]");
    if (u) {
      stopTour();
      selectUnit(selected === u.dataset.unit ? "all" : u.dataset.unit);
    } else if (p) {
      stopTour();
      selectUnit(selected === p.dataset.pin ? "all" : p.dataset.pin);
    } else if (d) showUnit(d.dataset.detail);
    else if (g) showGroup(g.dataset.group);
    else if (e.target.closest("#ageDetail")) showData();
    else if (
      e.target.closest("#jobDetail") ||
      e.target.closest("#researchDetail")
    )
      showData();
  });
  document.addEventListener("keydown", (e) => {
    const t = e.target.closest('[role="button"]');
    if (t && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      t.click();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopTour();
  });
  window.addEventListener("resize", fit);
  fit();
  clock();
  setInterval(clock, 1000);
  renderAge();
  render();
  fetch("assets/wuhan.json")
    .then((r) => {
      if (!r.ok) throw Error("地图轮廓读取失败");
      return r.json();
    })
    .then((j) => {
      geo = j;
      if (["overview", "home"].includes(view)) renderCenter();
    })
    .catch(() => {
      $("#mapCaption").innerHTML =
        "<span>地图轮廓暂不可用 · 园区方位示意仍可查看</span>";
      toast("行政区轮廓未加载，请刷新页面");
    });
})();
