/**
 * 生产计划 API 路由
 * 提供生产计划的 CRUD 操作
 */

import { Router, Request, Response } from 'express';
import { getDatabase, saveDatabase } from '../db';
import { queryToObjects, execCount } from '../utils/queryHelper';
import { validateQuery } from '../middleware/validate';
import { productionPlanListQuerySchema } from '../middleware/schemas';

const router = Router();

// ============================================
// 辅助函数
// ============================================

/**
 * 2026-06-15: 规范化逗号分隔字符串字段（plantingMode / orderId / orderCode 等）
 * 后端期望存 string，但前端历史路径可能传 array / object,落库后变脏数据导致列表崩溃
 * 这里统一兜底:array → join(','), object → '', string/number → String
 */
function normalizeCommaString(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(item => String(item)).join(',');
  if (typeof v === 'object') return ''; // 历史脏数据(对象)直接清空
  return String(v);
}

/**
 * 生成唯一ID
 */
function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * API字段映射：queryToObjects返回的camelCase字段 -> 前端期望的字段名
 * 注意：queryToObjects已经将数据库snake_case转为camelCase，所以这里直接映射camelCase字段
 */
function mapFieldsToFrontend(item: Record<string, unknown>): Record<string, unknown> {
  const fieldMap: Record<string, string> = {
    // id保持不变
    id: 'id',
    // planCode -> batchCode (前端期望)
    planCode: 'batchCode',
    planName: 'batchName',
    planType: 'planType',
    cropName: 'cropName',
    // 2026-06-05: 新增 cropCode 字段映射（修复弹窗作物品种显示空）
    cropCode: 'cropCode',
    // cropVariety -> variety (前端期望)
    cropVariety: 'variety',
    greenhouseName: 'greenhouseName',
    greenhouseId: 'greenhouseId',
    areaName: 'areaName',
    areaId: 'areaId',
    plannedQuantity: 'targetQuantity',
    actualQuantity: 'actualYield',
    plantingDate: 'startDate',
    expectedHarvestDate: 'expectedHarvestDate',
    actualHarvestDate: 'actualHarvestDate',
    plantingArea: 'plantingArea',
    plantingMode: 'plantingMode',
    responsiblePerson: 'responsiblePerson',
    status: 'status',
    stage: 'stage',
    stageName: 'stageName',
    targetYield: 'targetYield',
    actualYield: 'actualYield',
    priority: 'priority',
    remarks: 'remarks',
    createBy: 'publisher',
    createTime: 'createTime',
    // DB 列 update_time -> 前端 CropBatch.lastModifyDate（与编辑/详情弹窗字段名对齐）
    updateTime: 'lastModifyDate',
    // 额外字段
    planDetail: 'planDetail',
    locationName: 'locationName',
    targetQuantity: 'targetQuantity',
    unit: 'unit',
    supplierName: 'supplierName',
    seedQuantity: 'seedQuantity',
    seedlingSiteName: 'seedlingSiteName',
    targetSeedlingCount: 'targetSeedlingCount',
    endType: 'endType',
    batchStatus: 'batchStatus',
    planDetailFileName: 'planDetailFileName',
    // 关联订单字段
    orderId: 'orderId',
    orderCode: 'orderCode',
    // 执行状态字段
    executionStatus: 'executionStatus',
  };

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(item)) {
    const mappedKey = fieldMap[key] || key;
    result[mappedKey] = value;
  }
  return result;
}

/**
 * 将数组中所有对象进行字段转换
 */
function mapArrayToFrontend(items: Record<string, unknown>[]): Record<string, unknown>[] {
  return items.map(item => mapFieldsToFrontend(item));
}

/**
 * 生产计划类型前缀映射（与前端 src/types/index.ts 的 PlanTypeCodePrefix 一致）
 * - 种植计划 planting     → ZZ (Zhong Zhi)
 * - 育种计划 seed_breeding → JZ (Ji Zhong)
 * - 育苗计划 seedling      → YM (Yang Miao)
 */
const PLAN_TYPE_PREFIX: Record<string, string> = {
  planting: 'ZZ',
  seed_breeding: 'JZ',
  seedling: 'YM',
};

/**
 * 查询当日某前缀下的最大序号
 * 匹配格式: {prefix} + YYYYMMDD + - + 3位序号 (如 ZZ20260607-001)
 */
function getTodayMaxSerial(prefix: string, dateStr: string): number {
  const db = getDatabase();
  // LIKE 模式: 前缀(2) + 日期(8) + '-' + 3位序号占位 = 14 字符
  const pattern = `${prefix}${dateStr}-___`;
  const expectedLength = prefix.length + 8 + 1 + 3; // 14
  const stmt = db.prepare(`
    SELECT plan_code FROM production_plans
    WHERE plan_code LIKE ? AND LENGTH(plan_code) = ?
    ORDER BY plan_code DESC LIMIT 1
  `);
  stmt.bind([pattern, expectedLength]);

  let maxSerial = 0;
  if (stmt.step()) {
    const row = stmt.getAsObject() as { plan_code: string };
    const serialStr = row.plan_code.slice(-3);
    maxSerial = parseInt(serialStr, 10) || 0;
  }
  stmt.free();
  return maxSerial;
}

/**
 * 生成生产计划编码
 * 格式: {前缀}{YYYYMMDD}-{3位流水号}
 * 例: ZZ20260607-001 / JZ20260607-001 / YM20260607-001
 */
function generatePlanCode(type: string): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const dateStr = `${year}${month}${day}`;

  // 未知类型 fallback 到 PP
  const prefix = PLAN_TYPE_PREFIX[type] || 'PP';
  const nextSerial = getTodayMaxSerial(prefix, dateStr) + 1;
  const seq = String(nextSerial).padStart(3, '0');
  return `${prefix}${dateStr}-${seq}`;
}

// ============================================
// 生产计划基础 API
// ============================================

/**
 * 获取所有生产计划
 * GET /api/production-plans
 * Query: crop_name, status, plan_type, keyword, page, limit
 *
 * P0-08: 加 Zod query 校验 + LIKE 通配符转义（% _ → \% \_，加 ESCAPE '\\'）
 */
router.get('/', validateQuery(productionPlanListQuerySchema), (req: Request, res: Response) => {
  try {
    const db = getDatabase();
    const {
      crop_name,
      status,
      plan_type,
      keyword,
      page = 1,
      limit
    } = req.query;

    let sql = 'SELECT * FROM production_plans WHERE 1=1';
    const params: (string | number)[] = [];

    // P0-08: LIKE 通配符转义函数（% _ 需要转义避免用户输入触发通配）
    const escapeLike = (s: string): string => s.replace(/[%_\\]/g, ch => '\\' + ch);

    if (crop_name) {
      sql += " AND crop_name LIKE ? ESCAPE '\\'";
      params.push(`%${escapeLike(String(crop_name))}%`);
    }

    if (status) {
      sql += ' AND status = ?';
      params.push(status as string);
    }

    if (plan_type) {
      sql += ' AND plan_type = ?';
      params.push(plan_type as string);
    }

    if (keyword) {
      // P0-08: 转义后用 ESCAPE '\\' 让 SQLite 把 \% \_ 当字面量
      sql += " AND (plan_code LIKE ? ESCAPE '\\' OR crop_name LIKE ? ESCAPE '\\' OR plan_name LIKE ? ESCAPE '\\')";
      const kw = `%${escapeLike(String(keyword))}%`;
      params.push(kw, kw, kw);
    }

    const countSql = sql;
    // H-10: 拆 count 与分页两个变量，避免共享 params 后分页时把 count 偏移量也算进去
    const countParams: (string | number)[] = [...params];
    sql += ' ORDER BY create_time DESC';

    // 获取总数
    const total = execCount(db, countSql, countParams);

    // 2026-10-31 P0 修复：之前 limit 默认 50 → 第 51 条起被静默截断（前端是客户端分页，
    // 服务端永远不传 page/limit）。改为：未显式传 limit 时不加 LIMIT 子句，返回全量
    if (limit !== undefined) {
      const offset = (Number(page) - 1) * Number(limit);
      sql += ` LIMIT ? OFFSET ?`;
      params.push(Number(limit), offset);
    }

    // 获取数据列表
    const items = queryToObjects(db, sql, params);

    // 转换字段格式为camelCase
    const camelItems = mapArrayToFrontend(items as Record<string, unknown>[]);

    res.json({
      success: true,
      data: camelItems,
      meta: { total, page: Number(page), limit: limit !== undefined ? Number(limit) : total }
    });
  } catch (error) {
    console.error('获取生产计划列表失败:', error);
    res.status(500).json({ success: false, error: '获取生产计划列表失败' });
  }
});

/**
 * 生成生产计划编码（必须在 /:id 路由前注册，否则会被 :id 匹配走 404）
 * GET /api/production-plans/generate-code?planType=xxx
 */
router.get('/generate-code', (req: Request, res: Response) => {
  try {
    const planType = (req.query.planType as string) || '';
    const code = generatePlanCode(planType);
    res.json({ success: true, code });
  } catch (error) {
    console.error('生成生产计划编码失败:', error);
    res.status(500).json({ success: false, error: '生成生产计划编码失败' });
  }
});

/**
 * 获取单个生产计划
 * GET /api/production-plans/:id
 */
router.get('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const db = getDatabase();

    const items = queryToObjects<Record<string, unknown>>(
      db,
      'SELECT * FROM production_plans WHERE id = ?',
      [id]
    );

    if (!items || items.length === 0) {
      return res.status(404).json({ success: false, error: '生产计划不存在' });
    }

    // 转换字段格式为前端期望格式
    const camelItem = mapFieldsToFrontend(items[0]);
    res.json({ success: true, data: camelItem });
  } catch (error) {
    console.error('获取生产计划详情失败:', error);
    res.status(500).json({ success: false, error: '获取生产计划详情失败' });
  }
});

/**
 * 创建生产计划
 * POST /api/production-plans
 */
router.post('/', (req: Request, res: Response) => {
  try {
    const db = getDatabase();
    const {
      id,
      batchCode,
      batchName,
      planType,
      cropName,
      cropCode,
      variety,
      greenhouseName,
      greenhouseId,
      areaName,
      areaId,
      targetQuantity,
      targetYield,
      actualYield,
      startDate,
      expectedHarvestDate,
      actualHarvestDate,
      status,
      priority,
      remarks,
      publisher,
      createBy,
      responsiblePerson,
      unit,
      publishDate,
      batchStatus,
      planDetail,
      planDetailFileName,
      plantingArea,
      plantingAreaUnit,
      plantingMode,
      supplierName,
      seedlingSiteName,
      seedQuantity,
      targetSeedlingCount,
      targetInputCount,
      targetOutputCount,
      orderId,
      orderCode,
      executionStatus
    } = req.body;

    // M-13: 后端自动生成 id（前端未传 或 传了重复 id 都不会 500）
    // 1) id 为空 → 自动生成
    // 2) id 已存在 → 自动生成新 id
    let finalId = id;
    if (!finalId || finalId.trim() === '') {
      finalId = `PP${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    } else {
      const idExists = db.exec(`SELECT 1 FROM production_plans WHERE id = '${finalId.replace(/'/g, "''")}'`);
      if (idExists.length > 0 && idExists[0].values.length > 0) {
        finalId = `PP${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      }
    }
    req.body.id = finalId;

    const now = new Date().toISOString();
    const code = batchCode || generatePlanCode(planType);

    db.run(`
      INSERT INTO production_plans (
        id, plan_code, plan_name, plan_type, crop_name, crop_variety, crop_code,
        greenhouse_name, greenhouse_id, area_name, planned_quantity, actual_quantity,
        planting_date, expected_harvest_date, actual_harvest_date,
        status, priority, remarks, create_by, create_time, update_time,
        responsible_person, unit, publish_date, batch_status,
        plan_detail, plan_detail_file_name, planting_area, planting_area_unit, planting_mode,
        supplier_name, seedling_site_name, seed_quantity, target_seedling_count,
        target_input_count, target_output_count, target_expanded_count,
        order_id, order_code, execution_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      finalId,
      code,
      batchName || '',
      planType || '',
      cropName || '',
      variety || '',
      cropCode || '',             // 2026-10-31 P0 修复：crop_code 之前从未落库（详情/编辑回显只能靠兜底猜测）
      greenhouseName || '',
      normalizeCommaString(greenhouseId), // 2026-10-31 修复：greenhouse_id 列此前从未写入
      areaName || '',
      targetQuantity || targetYield || 0,
      0,
      startDate || '',
      expectedHarvestDate || '',
      '',
      status || 'planning',
      priority || 'normal',
      remarks || '',
      publisher || createBy || '',
      now,
      now,
      responsiblePerson || '',
      unit || '',
      publishDate || '',
      batchStatus || 'draft',
      planDetail || '',
      planDetailFileName || '',
      plantingArea || 0,
      plantingAreaUnit || 'm²',
      normalizeCommaString(plantingMode),
      supplierName || '',
      seedlingSiteName || '',
      seedQuantity || 0,
      targetSeedlingCount || 0,
      targetInputCount || 0,      // 2026-06-14: 目标投入（母株/种子/分株基数）
      targetOutputCount || 0,     // 2026-06-14: 目标产出（成活苗/扩繁子苗/嫁接苗）
      0,                          // target_expanded_count（已废弃，保留 schema 列防回滚）
      normalizeCommaString(orderId),
      normalizeCommaString(orderCode),
      executionStatus || 'pending_execution'
    ]);

    saveDatabase();

    // 返回完整数据（与 GET /:id 保持一致）
    const createdPlans = queryToObjects<Record<string, unknown>>(
      db,
      'SELECT * FROM production_plans WHERE id = ?',
      [finalId]
    );
    const createdData = createdPlans.length > 0 ? mapFieldsToFrontend(createdPlans[0]) : null;

    res.status(201).json({ success: true, message: '生产计划创建成功', data: createdData });
  } catch (error: any) {
    console.error('创建生产计划失败:', error);
    res.status(500).json({ success: false, error: '创建生产计划失败: ' + error.message });
  }
});

/**
 * 更新生产计划
 * PUT /api/production-plans/:id
 */
router.put('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    const now = new Date().toISOString();
    const db = getDatabase();

    // 先查询当前数据
    const stmt = db.prepare('SELECT * FROM production_plans WHERE id = ?');
    stmt.bind([id]);
    let plan: Record<string, unknown> | null = null;
    if (stmt.step()) {
      plan = stmt.getAsObject();
    }
    stmt.free();

    if (!plan) {
      return res.status(404).json({ success: false, error: '生产计划不存在' });
    }

    // 构建更新字段映射 (camelCase -> snake_case)
    const fieldMap: Record<string, string> = {
      planCode: 'plan_code',
      planName: 'plan_name',
      planType: 'plan_type',
      cropName: 'crop_name',
      // 2026-10-31 P0 修复：白名单补齐 cropCode/startDate/greenhouseId ——
      // 之前批量编辑弹窗改"作物品种""开始时间"被 H-09 过滤静默丢弃（保存成功但数据没变）
      cropCode: 'crop_code',
      variety: 'crop_variety',
      cropVariety: 'crop_variety',
      greenhouseName: 'greenhouse_name',
      greenhouseId: 'greenhouse_id',
      areaName: 'area_name',
      plannedQuantity: 'planned_quantity',
      targetQuantity: 'planned_quantity',
      targetYield: 'planned_quantity',
      actualQuantity: 'actual_quantity',
      plantingDate: 'planting_date',
      startDate: 'planting_date',
      expectedHarvestDate: 'expected_harvest_date',
      actualHarvestDate: 'actual_harvest_date',
      status: 'status',
      priority: 'priority',
      remarks: 'remarks',
      createBy: 'create_by',
      responsiblePerson: 'responsible_person',
      unit: 'unit',
      publishDate: 'publish_date',
      batchStatus: 'batch_status',
      planDetail: 'plan_detail',
      planDetailFileName: 'plan_detail_file_name',
      plantingArea: 'planting_area',
      plantingAreaUnit: 'planting_area_unit',
      plantingMode: 'planting_mode',
      supplierName: 'supplier_name',
      seedlingSiteName: 'seedling_site_name',
      seedQuantity: 'seed_quantity',
      targetSeedlingCount: 'target_seedling_count',
      // 2026-06-14: 育苗目标语义分流字段
      targetInputCount: 'target_input_count',
      targetOutputCount: 'target_output_count',
      // 关联订单字段
      orderId: 'order_id',
      orderCode: 'order_code',
      // 执行状态字段
      executionStatus: 'execution_status',
    };

    const updateFields: string[] = [];
    const values: (string | number | null)[] = [];

    // L-10: TODO — DB 列名仍以 snake_case 存储，camelCase 字段名通过 fieldMap 翻译
    //  后续迁移到统一 camelCase 列时再删 fieldMap
    // H-09: 过滤合法字段，只允许 fieldMap 声明的字段写入；丢弃未声明 key（防 SQL 注入 + 脏数据）
    const allowedKeys = new Set(Object.keys(fieldMap));
    // 2026-06-15: 这些字段是逗号分隔字符串，但前端历史路径可能传 array/object，必须 normalize
    const commaStringFields = new Set(['plantingMode', 'orderId', 'orderCode']);
    for (const [key, value] of Object.entries(updates)) {
      if (key === 'id') continue;
      if (!allowedKeys.has(key)) continue; // 丢弃未声明字段

      const dbField = fieldMap[key];
      updateFields.push(`${dbField} = ?`);
      const normalized = commaStringFields.has(key)
        ? normalizeCommaString(value)
        : (value as string | number | null);
      values.push(normalized);
    }

    if (updateFields.length === 0) {
      return res.status(400).json({ success: false, error: '没有需要更新的字段' });
    }

    updateFields.push('update_time = ?');
    values.push(now);
    values.push(id);

    db.run(`UPDATE production_plans SET ${updateFields.join(', ')} WHERE id = ?`, values);
    saveDatabase();

    // 查询更新后的完整数据并返回（自动 camelCase 转换）
    const updatedPlans = queryToObjects<Record<string, unknown>>(
      db,
      'SELECT * FROM production_plans WHERE id = ?',
      [id]
    );
    const updatedData = updatedPlans.length > 0 ? mapFieldsToFrontend(updatedPlans[0]) : null;

    res.json({ success: true, message: '生产计划更新成功', data: updatedData });
  } catch (error) {
    console.error('更新生产计划失败:', error);
    res.status(500).json({ success: false, error: '更新生产计划失败' });
  }
});

/**
 * 批量删除生产计划
 * DELETE /api/production-plans/batch?ids=id1,id2,id3
 * 注意：此路由必须放在 /:id 路由之前，否则 /batch 会被当作 :id 参数
 *
 * M-12: 用 BEGIN/COMMIT 事务包裹批量删除，try/catch ROLLBACK
 */
router.delete('/batch', (req: Request, res: Response) => {
  try {
    const { ids } = req.query;
    if (!ids || typeof ids !== 'string') {
      return res.status(400).json({ success: false, error: '缺少ids参数' });
    }

    const idArray = ids.split(',').map(id => id.trim()).filter(Boolean);
    if (idArray.length === 0) {
      return res.status(400).json({ success: false, error: 'ids参数格式错误' });
    }

    const db = getDatabase();

    // M-12: 事务包裹批量删除（任一失败回滚全部）
    db.exec('BEGIN');
    try {
      const stmt = db.prepare(`DELETE FROM production_plans WHERE id = ?`);
      for (const id of idArray) {
        stmt.bind([id]);
        stmt.step();
        stmt.reset();
      }
      stmt.free();
      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }
    saveDatabase();

    res.json({ success: true, message: `成功删除${idArray.length}条生产计划` });
  } catch (error) {
    console.error('批量删除生产计划失败:', error);
    res.status(500).json({ success: false, error: '批量删除生产计划失败' });
  }
});

/**
 * 批量删除生产计划（POST 版本，对应前端 L-01 改的 POST body）
 * POST /api/production-plans/batch/delete
 * Body: { ids: string[] }
 *
 * 与 DELETE /batch 行为一致；走 POST 避免 URL 长度限制
 */
router.post('/batch/delete', (req: Request, res: Response) => {
  try {
    const { ids } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, error: '缺少ids参数' });
    }

    const idArray = ids.map((id: unknown) => String(id).trim()).filter(Boolean);
    if (idArray.length === 0) {
      return res.status(400).json({ success: false, error: 'ids参数格式错误' });
    }

    const db = getDatabase();

    // M-12: 事务包裹
    db.exec('BEGIN');
    try {
      const stmt = db.prepare(`DELETE FROM production_plans WHERE id = ?`);
      for (const id of idArray) {
        stmt.bind([id]);
        stmt.step();
        stmt.reset();
      }
      stmt.free();
      db.exec('COMMIT');
    } catch (txErr) {
      db.exec('ROLLBACK');
      throw txErr;
    }
    saveDatabase();

    res.json({ success: true, message: `成功删除${idArray.length}条生产计划` });
  } catch (error) {
    console.error('批量删除生产计划失败:', error);
    res.status(500).json({ success: false, error: '批量删除生产计划失败' });
  }
});

/**
 * 删除生产计划
 * DELETE /api/production-plans/:id
 */
router.delete('/:id', (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const db = getDatabase();

    // 检查生产计划是否存在
    const stmt = db.prepare('SELECT * FROM production_plans WHERE id = ?');
    stmt.bind([id]);
    let plan: Record<string, unknown> | null = null;
    if (stmt.step()) {
      plan = stmt.getAsObject();
    }
    stmt.free();

    if (!plan) {
      return res.status(404).json({ success: false, error: '生产计划不存在' });
    }

    // 所有状态的生产计划都可以删除
    // if (plan.batch_status !== 'draft' && plan.batch_status !== 'cancelled') {
    //   return res.status(400).json({ success: false, error: '只允许删除草稿或已取消的生产计划' });
    // }

    db.run('DELETE FROM production_plans WHERE id = ?', [id]);
    saveDatabase();

    res.json({ success: true, message: '生产计划删除成功' });
  } catch (error) {
    console.error('删除生产计划失败:', error);
    res.status(500).json({ success: false, error: '删除生产计划失败' });
  }
});

// ============================================
// 生产计划统计 API
// ============================================

/**
 * 获取生产计划统计数据
 * GET /api/production-plans/stats/summary
 *
 * L-11: unused — 前端无调用（ProductionStatsCards 改用本地 batches 派生计算）
 * 保留路由以备未来扩展；勿删
 */
router.get('/stats/summary', (req: Request, res: Response) => {
  try {
    const db = getDatabase();

    const sql = `
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'planning' THEN 1 ELSE 0 END) as planning,
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approved,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as in_progress,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled,
        SUM(planned_quantity) as total_planned,
        SUM(actual_quantity) as total_actual
      FROM production_plans
    `;

    const stmt = db.prepare(sql);
    stmt.step();
    const stats = stmt.getAsObject();
    stmt.free();

    res.json({ success: true, data: stats });
  } catch (error) {
    console.error('获取生产计划统计失败:', error);
    res.status(500).json({ success: false, error: '获取生产计划统计失败' });
  }
});

export default router;
