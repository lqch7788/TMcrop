/**
 * 生产计划字典补齐：area_unit 类别 + unit 补 kg（2026-10-31）
 *
 * 背景（生产计划页面全量审核发现）：
 *   1. `area_unit` 字典类别在 dictionary_categories / dictionaries 中完全缺失 →
 *      生产计划新增/编辑弹窗的「面积单位」下拉为空，用户无法选择
 *   2. `unit` 字典类别缺 `kg` → 历史生产计划有 3 条以 'kg' 落库，
 *      DictSelect 回显不出该值（下拉空白），表单显示值与实际提交值不一致
 *
 * 幂等：按 categories.code / (category_code, dict_code) 先查后插，重复执行不会产生重复行
 *
 * ⚠️ 必须先停后端（sql.js 内存快照会覆盖外部改盘）
 *
 * 用法：
 *   停服 → node server/scripts/db-migrations/addProductionPlanUnitDict.cjs           # 干跑
 *         node server/scripts/db-migrations/addProductionPlanUnitDict.cjs --apply     # 执行
 *
 * 影响表：dictionary_categories（新增 1 行）、dictionaries（新增 4 行），不改任何已有数据
 */
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

const APPLY = process.argv.includes('--apply');
const DB = path.join(__dirname, '..', '..', 'data', 'yuanxingtu.db');

const AREA_UNITS = [
  ['m²', '平方米'],
  ['亩', '亩'],
  ['公顷', '公顷'],
];

async function main() {
  if (!fs.existsSync(DB)) {
    console.error('未找到数据库文件:', DB);
    process.exit(1);
  }
  const SQL = await initSqlJs();
  const db = new SQL.Database(fs.readFileSync(DB));

  const query = (sql, params = []) => {
    const stmt = db.prepare(sql);
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
  };

  const now = new Date().toISOString();
  const changes = [];

  // ① area_unit 类别
  const areaCat = query("SELECT id FROM dictionary_categories WHERE code = 'area_unit'");
  if (areaCat.length === 0) {
    changes.push("dictionary_categories: 新增 area_unit 类别");
    if (APPLY) {
      db.run(
        `INSERT INTO dictionary_categories (id, code, name, module, description, sort_order, status, created_at, updated_at)
         VALUES (?, 'area_unit', '面积单位', 'farm', '种植面积单位', 39, 'active', ?, ?)`,
        [`DC_AREA_UNIT_${Date.now()}`, now, now],
      );
    }
  } else {
    console.log('• area_unit 类别已存在，跳过');
  }

  // ② area_unit 字典项
  for (let i = 0; i < AREA_UNITS.length; i++) {
    const [code, label] = AREA_UNITS[i];
    const exists = query("SELECT id FROM dictionaries WHERE category_code = 'area_unit' AND dict_code = ?", [code]);
    if (exists.length > 0) {
      console.log(`• area_unit/${code} 已存在，跳过`);
      continue;
    }
    changes.push(`dictionaries: 新增 area_unit/${code}（${label}）`);
    if (APPLY) {
      db.run(
        `INSERT INTO dictionaries (id, category_code, dict_code, dict_label, dict_value, color, sort_order, is_default, status, display_name, created_at, updated_at)
         VALUES (?, 'area_unit', ?, ?, ?, 'blue', ?, 0, 'active', ?, ?, ?)`,
        [`AU_${i + 1}`, code, label, code, i + 1, label, now, now],
      );
    }
  }

  // ③ unit 补 kg（历史数据回显用）
  const kg = query("SELECT id FROM dictionaries WHERE category_code = 'unit' AND dict_code = 'kg'");
  if (kg.length === 0) {
    changes.push("dictionaries: 新增 unit/kg（千克(kg)）");
    if (APPLY) {
      db.run(
        `INSERT INTO dictionaries (id, category_code, dict_code, dict_label, dict_value, color, sort_order, is_default, status, display_name, created_at, updated_at)
         VALUES ('UNIT_KG', 'unit', 'kg', '千克(kg)', 'kg', 'blue', 90, 0, 'active', '千克(kg)', ?, ?)`,
        [now, now],
      );
    }
  } else {
    console.log('• unit/kg 已存在，跳过');
  }

  if (changes.length === 0) {
    console.log('无需变更。');
    return;
  }

  console.log(APPLY ? '\n执行以下变更：' : '\n[干跑] 将执行以下变更：');
  changes.forEach((c) => console.log('  - ' + c));

  if (APPLY) {
    const data = db.export();
    fs.writeFileSync(DB, Buffer.from(data));
    console.log(`\n✅ 已写入 ${DB}（${changes.length} 项）`);
  } else {
    console.log('\n加 --apply 执行。');
  }
}

main().catch((e) => {
  console.error('迁移失败:', e);
  process.exit(1);
});
