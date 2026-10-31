/**
 * 生产计划页面
 * 精简后的主组件，逻辑全部抽取到 useProductionPage hook
 */
import { Download, FileText, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui';
import { useProductionPage } from './hooks/useProductionPage';
import { ProductionStatsCards } from './ProductionStatsCards';
import { ProductionFilters } from './ProductionFilters';
import { ProductionTable } from './ProductionTable';
import {
  CreateBatchModal,
  BatchDetailModal,
  BatchEditModal,
  VoidWarningModal,
  DeleteWarningModal,
} from './modals';
import { MaterialExportModal } from '@/components/warehouse/MaterialExportModal';
import { useAuthStore } from '@/stores';
// 2026-10-26：无权限按钮「可见但灰化 + 点击提示」
import { guardByPermission, PERMISSION_DENIED_CLASS as DENIED } from '@/hooks/usePermissionAction';

export default function ProductionPage() {
  // 2026-10-25：按钮级权限改为真实判定（此前硬编码 true，任何人可增删改）
  // 2026-10-31 P0 修复：权限是登录后异步加载的。若只订阅 hasProcessPermission 的函数引用，
  //   加载完成不会触发重渲染 → 刷新后按钮永久灰化（直到用户碰任意筛选才恢复）。
  //   这里额外订阅 isAdmin/authorities 原始状态，作为权限就绪信号。
  const hasProcessPermission = useAuthStore((s) => s.hasProcessPermission);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const authorities = useAuthStore((s) => s.authorities);
  const permissionsReady = isAdmin || authorities.length > 0;
  const hook = useProductionPage();

  const canCreate = permissionsReady && hasProcessPermission('PROC_PLAN', 'create');
  const canDelete = permissionsReady && hasProcessPermission('PROC_PLAN', 'delete');
  const canExport = permissionsReady && hasProcessPermission('PROC_PLAN', 'export');

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white rounded-xl p-6 shadow-none">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-emerald-500 to-green-600 flex items-center justify-center">
              <FileText className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">生产计划</h1>
              <p className="text-gray-500">管理种植批次、生产计划和技术方案</p>
            </div>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <ProductionStatsCards batches={hook.batches} />

      {/* Filters */}
      <ProductionFilters
        batchCodeSearch={hook.batchCodeSearch}
        plantingModeSearch={hook.plantingModeSearch}
        cropNameSearch={hook.cropNameSearch}
        varietySearch={hook.varietySearch}
        greenhouseSearch={hook.greenhouseSearch}
        statusFilter={hook.statusFilter}
        planTypeFilter={hook.planTypeFilter}
        onBatchCodeChange={hook.setBatchCodeSearch}
        onPlantingModeChange={hook.setPlantingModeSearch}
        onCropNameChange={hook.setCropNameSearch}
        onVarietyChange={hook.setVarietySearch}
        onGreenhouseChange={hook.setGreenhouseSearch}
        onStatusChange={hook.setStatusFilter}
        onPlanTypeChange={hook.setPlanTypeFilter}
        onReset={hook.resetFilters}
      />

      {/* 生产计划列表 */}
      <div className="bg-white rounded-xl shadow-sm overflow-hidden border border-gray-100">
        <div className="p-4 border-b border-gray-100 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-gray-900">生产计划列表</h3>
          {hook.exportMode ? (
            <div className="flex gap-2">
              <Button size="sm" onClick={hook.handleConfirmExport}>
                <Download className="w-4 h-4" />
                确认导出
              </Button>
              <Button size="sm" variant="secondary" onClick={hook.handleCancelExport}>
                <X className="w-4 h-4" /> 取消
              </Button>
            </div>
          ) : hook.batchDeleteMode ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={() => hook.setShowDeleteWarning(true)}
                disabled={hook.selectedRows.length === 0}
              >
                <Trash2 className="w-4 h-4" />
                确认删除
              </Button>
              <Button size="sm" variant="secondary" onClick={() => {
                hook.setBatchDeleteMode(false);
                hook.setSelectedRows([]);
              }}>
                <X className="w-4 h-4" /> 取消
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              {/* 2026-10-26：按钮始终可见，无权限灰化 + 点击提示 */}
              <Button size="sm" onClick={guardByPermission(canCreate, '新增', () => hook.setShowCreateModal(true))}
                className={!canCreate ? DENIED : undefined}
                title={!canCreate ? '权限不足：需要「新增」权限' : undefined}>
                <Plus className="w-4 h-4" />
                新增
              </Button>
              <Button size="sm" variant="destructive" onClick={guardByPermission(canDelete, '删除', () => {
                hook.setBatchDeleteMode(true);
                hook.setSelectedRows([]);
              })}
                className={!canDelete ? DENIED : undefined}
                title={!canDelete ? '权限不足：需要「删除」权限' : undefined}>
                <Trash2 className="w-4 h-4" />
                删除
              </Button>
              <Button size="sm" onClick={guardByPermission(canExport, '导出', hook.handleExportClick)}
                className={!canExport ? DENIED : undefined}
                title={!canExport ? '权限不足：需要「导出」权限' : undefined}>
                <Download className="w-4 h-4" />
                导出
              </Button>
            </div>
          )}
        </div>

        <ProductionTable
          filteredBatches={hook.filteredBatches}
          currentPage={hook.currentPage}
          pageSize={hook.pageSize}
          exportMode={hook.exportMode}
          batchEditMode={hook.batchEditMode}
          batchDeleteMode={hook.batchDeleteMode}
          selectedRows={hook.selectedRows}
          onPageChange={hook.setCurrentPage}
          onPageSizeChange={hook.handlePageSizeChange}
          onSelectRow={hook.handleSelectRow}
          onSelectAll={hook.handleSelectAll}
          onBatchSelectAll={hook.handleBatchSelectAll}
          onBatchDeleteSelectAll={hook.handleBatchDeleteSelectAll}
          onBatchCodeClick={hook.setSelectedBatch}
          onEdit={hook.handleSingleEdit}
          totalCount={hook.filteredBatches.length}
        />
      </div>

      {/* Create Batch Modal */}
      <CreateBatchModal
        isOpen={hook.showCreateModal}
        onClose={hook.handleClose}
        onSaveDraft={hook.handleSaveDraft}
        onSubmitForApproval={hook.handleSubmitForApproval}
        formData={hook.formData}
        errors={hook.errors}
        greenhouses={hook.greenhouses}
        orders={hook.orders}
        onFormChange={hook.handleFormChange}
        onGenerateCode={hook.generateBatchCode}
      />

      {/* Batch Detail Modal */}
      <BatchDetailModal
        batch={hook.selectedBatch}
        onClose={() => hook.setSelectedBatch(null)}
      />

      {/* Export Format Modal */}
      <MaterialExportModal
        isOpen={hook.showExportModal}
        exportFormat={hook.exportFormat}
        selectedCount={hook.selectedRows.length}
        onFormatChange={hook.setExportFormat}
        onClose={() => hook.setShowExportModal(false)}
        onExport={hook.handleDoExport}
      />

      {/* Batch Edit Modal */}
      <BatchEditModal
        isOpen={hook.showBatchEditModal}
        selectedRows={hook.selectedRows}
        batches={hook.batches}
        greenhouses={hook.greenhouses}
        editedBatchCodes={hook.editedBatchCodes}
        editedBatches={hook.editedBatches}
        selectedBatchCode={hook.selectedBatchCode}
        onSelectedBatchCodeChange={hook.setSelectedBatchCode}
        onEditedBatchesChange={hook.setEditedBatches}
        onEditedBatchCodesChange={hook.setEditedBatchCodes}
        onClose={() => hook.setShowBatchEditModal(false)}
        onVoidWarning={() => hook.setShowVoidWarning(true)}
        onPublish={hook.handlePublish}
        onSave={hook.handleSave}
        onConfirmNext={hook.handleConfirmNext}
      />

      {/* Void Warning Modal */}
      <VoidWarningModal
        isOpen={hook.showVoidWarning}
        onClose={() => hook.setShowVoidWarning(false)}
        onConfirm={hook.handleVoidConfirm}
      />

      {/* Delete Warning Modal */}
      <DeleteWarningModal
        isOpen={hook.showDeleteWarning}
        selectedCount={hook.selectedRows.length}
        onClose={() => hook.setShowDeleteWarning(false)}
        onConfirm={hook.handleDeleteConfirm}
        // 2026-10-31 P1 修复：删除已发布/已完成计划会破坏生产追溯链，显式提示影响
        impactHint="已发布/已完成的计划删除后将无法追溯生产历史，请谨慎操作。"
      />
    </div>
  );
}
