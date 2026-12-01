import { readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const file = path.join(root, 'data/raw/work_unit_locations.csv')
const args = process.argv.slice(2)
const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }

function parseCsv(text) {
  const records = []; let record = []; let field = ''; let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"' && quoted && text[i + 1] === '"') { field += '"'; i++ }
    else if (c === '"') quoted = !quoted
    else if (c === ',' && !quoted) { record.push(field); field = '' }
    else if (c === '\n' && !quoted) { record.push(field.replace(/\r$/, '')); if (record.some(Boolean)) records.push(record); record = []; field = '' }
    else field += c
  }
  if (quoted) throw new Error('CSV 引号未闭合')
  if (field || record.length) { record.push(field.replace(/\r$/, '')); records.push(record) }
  return records
}
const encode = (value) => /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value

async function main() {
  if (args.includes('--help') || !arg('--unit')) {
    console.log('用法：node scripts/data/update-unit-locations.js --unit 单位简称 [--query 全称或地址] [--pick 候选序号 --confirm 类型/编号]')
    console.log('不指定 --pick 仅查询；确认候选后用 --pick 和 --confirm 写入，更新后运行 pnpm sync:data。每次仅请求一次。')
    return
  }
  const records = parseCsv(await readFile(file, 'utf8'))
  const headers = records.shift().map((h) => h.replace(/^\uFEFF/, ''))
  const required = ['unit_name', 'full_name', 'address', 'longitude', 'latitude', 'source', 'status']
  if (required.some((key) => !headers.includes(key))) throw new Error('位置表缺少必需字段')
  const rows = records.map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] || ''])))
  const unit = rows.find((row) => row.unit_name === arg('--unit'))
  if (!unit) throw new Error('单位不存在，请先在位置表中添加。')
  if (unit.unit_name === '分院机关') throw new Error('分院机关使用文献中心的位置；请更新文献中心。')
  const query = arg('--query') || unit.full_name || unit.address
  if (!query) throw new Error('请提供 --query 机构全称或详细地址。')
  const url = new URL('https://nominatim.openstreetmap.org/search')
  url.search = new URLSearchParams({ q: query, format: 'jsonv2', limit: '5', countrycodes: 'cn' })
  const response = await fetch(url, { headers: { 'User-Agent': 'PartyBuildingPanorama/1.0 (https://github.com/AleksandrLXX/PartyBuilding-Panorama)', Accept: 'application/json' }, signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`地理编码请求失败：${response.status}`)
  const candidates = (await response.json()).filter((item) => Number(item.lon) >= 113.5 && Number(item.lon) <= 115.1 && Number(item.lat) >= 29.8 && Number(item.lat) <= 31.5)
  if (!candidates.length) throw new Error('没有找到武汉范围内的候选位置；原文件未修改。')
  candidates.forEach((item, index) => console.log(`${index + 1}. ${item.display_name} [${item.lon}, ${item.lat}] OSM ${item.osm_type}/${item.osm_id}`))
  if (arg('--pick') === undefined) { console.log('以上为候选结果，不会自动保存；请核对后指定 --pick。'); return }
  const index = Number(arg('--pick')) - 1
  if (!Number.isInteger(index) || !candidates[index]) throw new Error('候选序号无效；原文件未修改。')
  const selected = candidates[index]
  if (arg('--confirm') !== `${selected.osm_type}/${selected.osm_id}`) throw new Error('候选 ID 不匹配；请重新核对并用 --confirm 类型/编号 确认，原文件未修改。')
  Object.assign(unit, { longitude: selected.lon, latitude: selected.lat, source: `OpenStreetMap ${selected.osm_type} ${selected.osm_id}`, status: '候选坐标待核实' })
  if (unit.unit_name === '文献中心') {
    const branch = rows.find((row) => row.unit_name === '分院机关')
    if (branch) Object.assign(branch, { longitude: unit.longitude, latitude: unit.latitude, address: unit.address, source: unit.source, status: unit.status })
  }
  const output = [headers, ...rows.map((row) => headers.map((header) => row[header]))].map((row) => row.map(encode).join(',')).join('\n') + '\n'
  const temporary = `${file}.${process.pid}.tmp`
  await writeFile(temporary, output, 'utf8')
  await rename(temporary, file)
  console.log('已写入候选坐标，请人工核实；运行 pnpm sync:data 发布。')
}

main().catch((error) => { console.error(error.message); process.exitCode = 1 })