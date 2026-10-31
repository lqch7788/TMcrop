/**
 * 生产计划导出 Hook
 * C5 阶段 2 拆分：从 useProductionPage.ts 抽出
 *
 * 负责：进入导出模式、确认导出、执行 Excel/CSV/Word 导出、取消导出
 */
import { useCallback } from 'react';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { showAlert } from '@/lib/dialogService';
import { logger } from '@/lib/logger';
import { todayLocal } from '../../../lib/dateUtils';
import { batchStatusLabels, ALL_MODE_LABELS, executionStatusLabels } from '../constants';
import { PlanTypeLabels } from '../../../types';
import type { CropBatch } from '../../../types';

interface UseProductionExportParams {
  batches: CropBatch[];
  selectedRows: string[];
  exportFormat: string;
  setExportMode: (v: boolean) => void;
  setSelectedRows: React.Dispatch<React.SetStateAction<string[]>>;
  setShowExportModal: (v: boolean) => void;
}

export function useProductionExport({
  batches,
  selectedRows,
  exportFormat,
  setExportMode,
  setSelectedRows,
  setShowExportModal,
}: UseProductionExportParams) {
  const handleExportClick = useCallback(() => {
    setExportMode(true);
    setSelectedRows([]);
  }, [setExportMode, setSelectedRows]);

  const handleConfirmExport = useCallback(() => {
    setShowExportModal(true);
  }, [setShowExportModal]);

  // L-02 + L-03: 用 xlsx 库生成真 Excel；batchStatusLabels 从 constants 复用
  const handleDoExport = useCallback(async () => {
    try {
      // 2026-10-31 P2 修复：空选拦截（之前 0 选中也能导出空文件）
      if (selectedRows.length === 0) {
        await showAlert('请先勾选要导出的生产计划');
        setShowExportModal(false);
        setExportMode(false);
        return;
      }

      const selectedData = batches.filter((b) => selectedRows.includes(b.id));
      // 2026-10-31 P2 修复：补计划类型/单位/关联订单/执行状态列；移除硬编码"版本号 V1.0"；
      // 种植模式/执行状态导出中文标签（此前导出原始英文码）
      const headers = [
        '生产计划批次号', '计划类型', '种植模式', '作物名称', '作物品种', '种植区域', '种植面积',
        '开始时间', '预计结束时间', '负责人', '目标产量', '单位', '发布人', '初次发布时间',
        '最后修改时间', '当前状态', '执行状态', '关联订单', '备注',
      ];
      const exportData = selectedData.map((row) => ({
        '生产计划批次号': row.batchCode,
        '计划类型': PlanTypeLabels[row.planType as keyof typeof PlanTypeLabels] || row.planType || '-',
        '种植模式': (row.plantingMode || '')
          .split(',')
          .map(v => ALL_MODE_LABELS[v.trim()] || v.trim())
          .filter(Boolean)
          .join('、') || '-',
        '作物名称': row.cropName,
        '作物品种': row.variety,
        '种植区域': row.greenhouseName,
        '种植面积': row.plantingArea,
        '开始时间': row.startDate,
        '预计结束时间': row.expectedHarvestDate,
        '负责人': row.responsiblePerson,
        '目标产量': row.targetYield,
        '单位': row.unit || '-',
        '发布人': row.publisher || '-',
        '初次发布时间': row.publishDate || '-',
        '最后修改时间': row.lastModifyDate || '-',
        '当前状态': batchStatusLabels[row.batchStatus || 'draft'] || '-',
        '执行状态': row.executionStatus ? (executionStatusLabels[row.executionStatus] || row.executionStatus) : '-',
        '关联订单': row.orderCode || '-',
        // CropBatch 的备注字段为 remarks（表单 description 落库到 remarks）
        '备注': row.remarks || '-',
      }));

      if (exportFormat === 'excel') {
        const ws = XLSX.utils.json_to_sheet(exportData, { header: headers });
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, '生产计划');
        const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
        const blob = new Blob([buf], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        saveAs(blob, `生产计划_${todayLocal()}.xlsx`);
      } else if (exportFormat === 'csv') {
        const ws = XLSX.utils.json_to_sheet(exportData, { header: headers });
        const csv = XLSX.utils.sheet_to_csv(ws);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        saveAs(blob, `生产计划_${todayLocal()}.csv`);
      } else if (exportFormat === 'word') {
        // word 仍用 html 包裹（无 docx 库时是常见方案）
        const escapeHtml = (s: unknown) =>
          String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
        const content = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"></head><body><table border="1">${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}${exportData.map((row) => `<tr>${headers.map((h) => `<td>${escapeHtml(row[h as keyof typeof row])}</td>`).join('')}</tr>`).join('')}</table></body></html>`;
        const blob = new Blob([content], { type: 'application/msword' });
        saveAs(blob, `生产计划_${todayLocal()}.doc`);
      }

      setShowExportModal(false);
      setExportMode(false);
      setSelectedRows([]);
    } catch (error) {
      logger.error('[ProductionPlan] 导出失败', error);
      await showAlert('导出失败，请重试');
      setShowExportModal(false);
      setExportMode(false);
      setSelectedRows([]);
    }
  }, [batches, selectedRows, exportFormat, setShowExportModal, setExportMode, setSelectedRows]);

  const handleCancelExport = useCallback(() => {
    setExportMode(false);
    setSelectedRows([]);
  }, [setExportMode, setSelectedRows]);

  return {
    handleExportClick,
    handleConfirmExport,
    handleDoExport,
    handleCancelExport,
  };
}
