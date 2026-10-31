// 统一删除警告弹窗组件
import { AlertTriangle, Check, Info, Trash2, X } from 'lucide-react';
import React from 'react';
import { Button } from '@/components/ui';

// 新的统一接口
interface DeleteConfirmModalProps {
  isOpen: boolean;
  selectedCount?: number;
  onClose?: () => void;
  onConfirm: () => void;
  title?: string;
  description?: string;
  /**
   * 2026-07-08 V3.4：影响提示（追溯链破坏风险等）
   * 传入时，弹窗会在 description 下方显示一个 amber 色块提醒用户
   * 业务影响。作物库存删除等"破坏性操作"应传入此 prop 提示用户谨慎删除。
   */
  impactHint?: string;
}

// 旧版接口类型1: show, onCancel, onConfirm
interface DeleteWarningModalLegacyProps1 {
  show: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  warningTitle?: string;
  warningMessages?: string[];
}

// 旧版接口类型2: isOpen, selectedCount, onClose, onConfirm
interface DeleteWarningModalLegacyProps2 {
  isOpen: boolean;
  selectedCount: number;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
}

export function DeleteConfirmModal({
  isOpen,
  selectedCount = 0,
  onClose,
  onConfirm,
  title = '删除警告',
  description,
  impactHint,
}: DeleteConfirmModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50">
      {/* 遮罩层 - 点击关闭 */}
      <div
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      {/* 弹窗本体 - 居中显示 (与 Modal 组件一致) */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white rounded-xl w-96 shadow-xl flex flex-col max-h-[90vh]">
        {/* 标题区 —— 2026-10-31 P1 修复：删除警告改用红色渐变表头
            （此前用绿色表头，危险操作配"通过色"语义错位） */}
        <div className="flex items-center justify-between px-6 py-3 bg-gradient-to-r from-red-500 via-red-600 to-red-500 flex-shrink-0 rounded-t-xl">
          <div className="flex items-center gap-2 text-white">
            <AlertTriangle className="w-5 h-5" />
            <h3 className="text-lg font-semibold text-white">{title}</h3>
          </div>
          {onClose && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="text-white hover:bg-red-500"
              aria-label="关闭"
            >
              <X className="w-5 h-5" />
            </Button>
          )}
        </div>

        {/* 内容区 - 与 Modal 一致 */}
        <div className="px-6 py-5 text-sm text-gray-600 space-y-2 flex-1">
          {description ? (
            <p style={{ whiteSpace: 'pre-line' }}>{description}</p>
          ) : (
            <>
              <p>确定要删除选中的 <strong>{selectedCount}</strong> 个项目吗？</p>
              <p>此操作 <strong className="text-red-600">无法恢复</strong>，删除后数据将永久丢失。</p>
            </>
          )}

          {/* 2026-07-08 V3.4：业务影响提示（追溯链破坏风险等）
              作物库存等"破坏性操作"调用方传入 impactHint 提醒用户谨慎删除 */}
          {impactHint && (
            <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-start gap-2">
              <Info className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
              <span className="flex-1">{impactHint}</span>
            </div>
          )}
        </div>

        {/* 底部 footer - 固定在弹窗底部，与 Modal 一致 */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-200 bg-gray-50 rounded-b-xl flex-shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            <X className="w-4 h-4" /> 取消
          </Button>
          <Button variant="destructive" size="sm" onClick={onConfirm}>
            <Trash2 className="w-4 h-4" /> 确认删除
          </Button>
        </div>
      </div>
    </div>
  );
}

// 向后兼容别名 - 旧版接口类型1 (show, onCancel, onConfirm)
export function DeleteWarningModalLegacy1({
  show,
  onCancel,
  onConfirm,
  warningTitle = '批量删除警告',
  warningMessages = ['所有选中的数据将被永久删除', '历史数据将无法恢复'],
}: DeleteWarningModalLegacyProps1) {
  if (!show) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-96 shadow-xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-red-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900">{warningTitle}</h3>
        </div>
        <div className="text-sm text-gray-600 space-y-2 mb-6">
          <p>删除后可能存在以下问题：</p>
          <ul className="list-disc list-inside space-y-1">
            {warningMessages.map((msg, index) => (
              <li key={index}>{msg}</li>
            ))}
          </ul>
        </div>
        <div className="flex gap-3">
          <Button variant="secondary" size="sm" onClick={onCancel} className="flex-1">
            <X className="w-4 h-4" /> 取消
          </Button>
          <Button variant="destructive" size="sm" onClick={onConfirm} className="flex-1">
            <Check className="w-4 h-4" /> 确认
          </Button>
        </div>
      </div>
    </div>
  );
}

// 向后兼容别名 - 旧版接口类型2 (isOpen, selectedCount, onClose, onConfirm)
export function DeleteWarningModalLegacy2({
  isOpen,
  selectedCount,
  onClose,
  onConfirm,
  title = '删除警告',
}: DeleteWarningModalLegacyProps2) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60]">
      <div className="bg-white rounded-xl w-full max-w-md shadow-xl">
        <div className="p-6">
          <div className="flex items-center gap-4 mb-4">
            <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
              <Trash2 className="w-6 h-6 text-red-600" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
            </div>
          </div>
          <div className="text-sm text-gray-600 space-y-3 mb-6">
            <p>确定要删除选中的 <strong>{selectedCount}</strong> 个项目吗？</p>
            <p>此操作 <strong className="text-red-600">无法恢复</strong>，删除后数据将永久丢失。</p>
          </div>
          <div className="flex gap-3">
            <Button variant="secondary" size="sm" onClick={onClose} className="flex-1">
              <X className="w-4 h-4" /> 取消
            </Button>
            <Button variant="destructive" size="sm" onClick={onConfirm} className="flex-1">
              <Trash2 className="w-4 h-4" /> 确认删除
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// 默认导出
export default DeleteConfirmModal;
