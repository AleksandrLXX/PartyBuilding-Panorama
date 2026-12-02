# 本地运行与数据切换

## 环境要求

- Node.js 18 或更高版本
- pnpm 10（仓库锁定版本见 `package.json`）
- Chrome / Edge 最新稳定版

## 启动

```bash
pnpm install
pnpm dev
```

打开 Vite 输出的本地地址；默认显示首页。导航可切换五个栏目，自动轮播默认间隔 30 秒，可在设置页开启或关闭。首页、组织建设、党建工作为当前已实现页面；先进案例、群团工作是轮播占位页。

## 系统设置

在屏幕右上角快速连续点击五次进入设置页（相邻两次点击间隔不超过 1.5 秒），可设置自动轮播开关、5–3600 秒切换间隔、全局数据源以及可选的 API 服务地址。保存或恢复默认设置后立即生效并持久保存在当前浏览器；其他设备需要分别设置。停留设置页时自动轮播暂停，返回业务页面后重新计时；设置页不会被加入轮播。

在党建工作地图上移动鼠标、拖动、缩放或使用键盘时轮播临时暂停；鼠标离开地图、触摸结束且焦点移出地图后，空闲 10 秒再重新按完整轮播间隔计时。单位详情打开期间也会暂停；手动关闭的轮播不会因地图操作而自动开启。

数据源选择“本地 CSV”或“后端 API”时将覆盖旧的单数据集本地配置；选择“跟随环境配置”时仍保留单数据集配置，并以环境变量为默认值。API 服务地址只允许 HTTP(S) 域名和端口，留空时使用 `VITE_API_BASE_URL`，再回退到同源；不应填写账号、密码或密钥。API 接口和跨域策略由后端配置，设置页面不会验证接口是否可用。切换数据源后返回页面会重新读取数据；失败时显示错误，不静默回退。

“字体样式”默认优先使用设备已安装的微软雅黑；未安装时回退随项目部署的思源黑体。也可选择思源黑体、思源宋体和站酷小薇体，预览并保存后仅影响当前浏览器，已有字体选择不会被覆盖。微软雅黑字体文件不随项目分发，如需各设备使用相同字形，请在展示设备上合法安装。开源字体无需外部字体服务，来源及 SIL OFL 授权文本见 [字体说明](../../public/fonts/README.md)；三个字体文件合计约 49 MB（47 MiB），发布时请保留字体及许可证。

“调试模式”默认关闭（开发和生产构建均相同），开启并保存后显示待核对统计、待定位单位及位置来源、状态等维护信息；恢复默认会再次关闭。开关只保存在当前浏览器，不修改原始数据，也不是访问权限控制。数据加载错误和演示数据标识始终保留，以免误认为数据真实或完整。

## 屏幕适配

- 以 1920×1080 CSS 像素为设计基准；全局样式中的 `px` 通过 PostCSS 按 16px 基准转换为 `rem`，根字号随视口宽高在 16px～32px 间缩放。3840×2160 视口相对 1080p 放大两倍，同时兼容浏览器及 Windows 显示缩放。
- 普通电脑的矮屏视口保留可读字号，内容过高时可纵向滚动；窄屏会调整为纵向布局。建议大屏浏览器使用全屏、16:9 分辨率，并检查 Windows 缩放及浏览器缩放比例。
- 党建工作地图采用 `@datapool/wuhan.geojson` 和 `@datapool/changsha.geojson` 提供区划轮廓（包声明 MIT，但底图原始来源与坐标系尚待核验），单位位置采用 WGS84 点位。地图只作展示，不作为测绘、导航或行政区划依据。公开发布前请核验底图原始授权、坐标系及国内地图审图要求。
- 默认武汉为主图、长沙显示在左下角小窗；点击小窗可交换城市。后续可在 `src/config/cityAreas.js` 中添加城市名称和坐标范围，并在 `src/config/mapCities.js` 中配置对应的边界数据。坐标范围用于初步归属，不代表行政边界的精确判定。

## 单位位置维护

“设置 → 单位位置”可逐单位填写已配置城市范围内的 WGS84 经度、纬度和地址并保存；本机覆盖保存在当前浏览器，不修改 CSV 或后台，也不自动同步到其他设备。选择“恢复数据源位置”删除该单位的本机覆盖。各单位可分别调整。

位置数据维护在 `data/raw/work_unit_locations.csv`；未核实的单位留空，地图列入“待定位”。初始坐标来自 OpenStreetMap 地理编码候选，校园/地址匹配可能有误，务必人工复核。文献中心官网及岩土所官网可用于地址核验：<https://www.whlib.cas.cn/>、<https://www.whrsm.ac.cn/>。OpenStreetMap 数据 © OpenStreetMap contributors，ODbL 1.0：<https://www.openstreetmap.org/copyright>。

维护脚本一次只查询一个单位，不进行批量或自动选择，调用 OpenStreetMap Nominatim：

```bash
node scripts/data/update-unit-locations.js --unit 文献中心 --query 中国科学院武汉文献情报中心
node scripts/data/update-unit-locations.js --unit 文献中心 --query 中国科学院武汉文献情报中心 --pick 1 --confirm node/13696390561
pnpm sync:data
```

第一条只列出候选项；核实后第二条才写入原始 CSV，`--confirm` 必须填写实际候选的 OSM 类型和编号，若两次查询顺序变化则不会误写。更新文献中心时同时更新分院机关基准位置；其他单位请用明确的全称或地址查询。脚本需要联网，请遵循 <https://operations.osmfoundation.org/policies/nominatim/>，不要并发或批量高频调用。地理编码结果需审核，且原始地址不会自动改成候选地址；发布 CSV 后刷新页面。API 模式须提供 `GET /api/dashboard/work_unit_locations`，否则地图显示位置加载错误并允许人工覆盖。

## 本地 CSV 数据维护

1. 将维护后的 UTF-8 CSV 放入 `data/raw`，文件名及表头严格遵循 [数据字典](../data/data-dictionary.md)。
2. 执行 `pnpm sync:data` 将 CSV 发布到 `public/data`。`pnpm build` 会自动同步；开发模式下如改了 CSV，执行同步后刷新浏览器。
3. 不要手工改 `public/data`；此目录是从 raw 生成的运行副本。原始填报 Excel 保留在 `data/raw/dangjiangongzuo.xlsx`。

## API 切换

可在设置页直接选择后端 API；也可复制 `.env.example` 为 `.env.local`，将 `VITE_DATA_SOURCE` 设为 `api` 并配置 `VITE_API_BASE_URL`，重启 Vite 后作为默认配置。后端需实现 `GET /api/dashboard/{dataset}`，响应字段及格式见 [数据字典](../data/data-dictionary.md)。选择“跟随环境配置”时，可在浏览器控制台设置 `localStorage.setItem('data_source_home_metrics', 'api')` 或 `'csv'` 覆盖单个数据集，清除该键恢复环境默认值。

## 构建与预览

```bash
pnpm build
pnpm preview
```

本项目使用 hash 路由；静态部署需保留 `public/data` 内容，并设置正确的 Vite `base`。生产构建会输出 bundle 体积提示，当前 Element Plus 在页面未使用时可考虑移除，减少首屏包体积。

## 常见问题

- 数据显示 404：确认 `public/data/{dataset}.csv` 存在，或先执行 `pnpm sync:data`；GitHub Pages 子路径由 `BASE_URL` 处理。
- CSV 中文乱码：统一将原始 CSV 保存为 UTF-8；读取端兼容常见 GBK/GB18030 编码。
- API 报错：确认环境变量已重启加载、接口返回非错误状态码、CORS/凭据策略符合部署方式。
- 党建工作页显示差异提示：这是原始 Excel 汇总与分类值的真实差异，核实之前不要改成推算值。
- 组织建设页出现“演示样例”：其数据为人工构造的占位样例，正式发布前必须替换为审核后的数据。
