/**
 * 生产计划作废警告弹窗
 * 2026-10-31 重写：改用统一 ui Modal 组件（此前为手写 fixed 弹窗，z-index 与遮罩/ESC 行为
 * 与 Modal 体系不一致）；确认动作由本弹窗承担（handleVoidConfirm 内的 showConfirm 已移除，
 * 消除"警告弹窗 + showConfirm"连续两次确认）；确认期间禁用按钮防双击
 */
import { AlertTriangle, XCircle, X } from 'lucide-react';
import { Modal, Button } from '@/components/ui';
import { useState } from 'react';

interface VoidWarningModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
}

export function VoidWarningModal({
  isOpen,
  onClose,
  onConfirm,
}: VoidWarningModalProps) {
  const [pending, setPending] = useState(false);

  const handleConfirm = async () => {
    if (pending) return;
    setPending(true);
    try {
      await onConfirm();
    } finally {
      setPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="作废生产计划警告"
      size="md"
      showFooter={true}
      footer={
        <div className="flex justify-end gap-3">
          <Button size="sm" variant="secondary" onClick={onClose} disabled={pending}>
            <X className="w-4 h-4" /> 取消
          </Button>
          <Button size="sm" variant="warning" onClick={handleConfirm} disabled={pending}>
            <XCircle className="w-4 h-4" /> {pending ? '提交中…' : '确认作废'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle className="w-6 h-6 text-amber-600" />
          </div>
          <p className="text-sm font-medium text-gray-700">请谨慎操作，确认要申请作废该生产计划吗？</p>
        </div>
        <div className="text-sm text-gray-600 space-y-3">
          <p>作废生产计划后可能存在以下风险：</p>
          <ul className="list-disc list-inside space-y-1.5">
            <li>可能影响后续计划的执行</li>
            <li>系统中无法使用该生产计划</li>
            <li>造成生产计划无法追溯</li>
            <li>已关联的任务和记录可能失效</li>
          </ul>
        </div>
      </div>
    </Modal>
  );
}
