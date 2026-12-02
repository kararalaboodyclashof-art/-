import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { LeaveRecord } from '../types';
import { UserX, X, AlertTriangle, ShieldCheck } from 'lucide-react';

interface LeaveModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const LeaveModal: React.FC<LeaveModalProps> = ({ isOpen, onClose }) => {
  const { currentShift, database, recordLeave, cancelLeave } = useApp();

  const [employeeId, setEmployeeId] = useState('');
  const [leaveType, setLeaveType] = useState<LeaveRecord['type']>('annual');
  const [reason, setReason] = useState('إجازة اعتيادية مجدولة');
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  if (!isOpen || !currentShift) return null;

  const currentLeaveIds = new Set(currentShift.leaves.map((l) => l.employeeId));
  const availableStaff = database.staff.filter((s) => s.isActive && !currentLeaveIds.has(s.id));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId) {
      setFormError('يرجى تحديد الموظف المجاز أولاً');
      return;
    }

    setFormError(null);
    await recordLeave(currentShift.id, employeeId, leaveType, reason);
    setEmployeeId('');
    onClose();
  };

  const handleCancelLeave = async (empId: string) => {
    await cancelLeave(currentShift.id, empId);
    setConfirmCancelId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl p-6 shadow-2xl max-w-lg w-full text-right max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <UserX className="w-5 h-5 text-rose-600" />
            <h3 className="font-bold text-slate-900 text-sm">
              إدارة الإجازات والغياب — الخفارة رقم {currentShift.number}
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current Active Leaves in Shift */}
        {currentShift.leaves.length > 0 && (
          <div className="mb-5 bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs">
            <h4 className="font-bold text-rose-900 mb-2">
              الإجازات المسجلة حالياً في هذه الخفارة ({currentShift.leaves.length}):
            </h4>
            <div className="space-y-1.5">
              {currentShift.leaves.map((leave) => {
                const staff = database.staff.find((s) => s.id === leave.employeeId);
                return (
                  <div
                    key={leave.employeeId}
                    className="flex items-center justify-between bg-white p-2 rounded-lg border border-rose-100"
                  >
                    <div>
                      <span className="font-bold text-slate-900">{staff?.name}</span>
                      <span className="text-[11px] text-slate-500 mr-2">
                        ({leave.type === 'sick' ? 'مرضية' : leave.type === 'annual' ? 'اعتيادية' : 'طارئة'} - {leave.reason})
                      </span>
                    </div>
                    {confirmCancelId === leave.employeeId ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleCancelLeave(leave.employeeId)}
                          className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-bold"
                        >
                          تأكيد الإلغاء
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-bold"
                        >
                          تراجع
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelId(leave.employeeId)}
                        className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition"
                      >
                        إلغاء الإجازة
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Register New Leave Form */}
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">
              {formError}
            </div>
          )}
          <div>
            <label className="block font-bold text-slate-700 mb-1">الموظف طالب الإجازة *</label>
            <select
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
              required
            >
              <option value="">-- اختر الموظف --</option>
              {availableStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.role === 'nurse' ? 'ممرض' : 'مساعد تخدير'})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">نوع الإجازة *</label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value as LeaveRecord['type'])}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
            >
              <option value="annual">إجازة اعتيادية مجدولة</option>
              <option value="sick">إجازة مرضية معتمدة</option>
              <option value="emergency">إجازة طارئة</option>
              <option value="administrative">عذر إداري / انتداب رسمي</option>
            </select>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">سبب أو مبرر الإجازة *</label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="اكتب السبب الإداري..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
              required
            />
          </div>

          {employeeId && (() => {
            const selectedStaff = database.staff.find((s) => s.id === employeeId);
            if (!selectedStaff?.pairedWithId) return null;
            const partner = database.staff.find((s) => s.id === selectedStaff.pairedWithId);
            return (
              <div className="p-3 bg-pink-50 rounded-xl border border-pink-200 text-pink-900 leading-relaxed text-[11px] flex items-start gap-2">
                <span className="font-black text-pink-700">ثنائي مرتبط:</span>
                <span>
                  الموظف مرتبط مع <strong>{partner?.name || selectedStaff.pairedWithName}</strong>. بمجرد تسجيل الإجازة، سيتم استبعاد {selectedStaff.name} تلقائياً، وسيقوم النظام بدمج الشريك المتبقي في <strong>تيم مؤقت (تعويض إجازة)</strong> مع زميل متاح، أو تحويله لكادر الإسناد لضمان استقرار الخفارة.
                </span>
              </div>
            );
          })()}

          <div className="p-3 bg-sky-50 rounded-xl border border-sky-200 text-sky-900 leading-relaxed text-[11px]">
            <strong>الاستبعاد التلقائي والعدالة:</strong> بمجرد تحديد الموظف كمجاز، يقوم النظام باستبعاده تلقائياً من جدول المناوبة وتوزيع الفترات والـ 18 ساعة على الكادر الحاضر، مع تدوير الفترة الحرجة (4:00ص - 6:00ص) بنظام الدوران العادل.
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-100"
            >
              إغلاق
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm"
            >
              تسجيل الإجازة وإعادة الجدولة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
