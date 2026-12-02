import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  getShiftPeriods,
  getPeriodSlotIds,
  getPeriodCoverageSummary,
  isNursingRole,
} from '../utils/fairnessEngine';
import { Role } from '../types';
import { Edit3, X, UserPlus, Check, Users } from 'lucide-react';

interface ManualOverrideModalProps {
  isOpen: boolean;
  periodIndex: number | null;
  onClose: () => void;
}

export const ManualOverrideModal: React.FC<ManualOverrideModalProps> = ({
  isOpen,
  periodIndex,
  onClose,
}) => {
  const { currentShift, database, updatePeriodAssignment, addStaffMember } = useApp();

  const [slot1Id, setSlot1Id] = useState<string>('');
  const [slot2Id, setSlot2Id] = useState<string>('');
  const [reason, setReason] = useState('تعديل تنظيمي مباشر بواسطة المشرف');

  // Inline "Add to Roster" state when user needs a colleague not yet listed
  const [addingForSlot, setAddingForSlot] = useState<1 | 2 | null>(null);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<Role>('nurse');
  const [isAddingStaff, setIsAddingStaff] = useState(false);

  useEffect(() => {
    if (currentShift && periodIndex !== null) {
      const assignment = currentShift.assignments.find((a) => a.periodIndex === periodIndex);
      const [id1, id2] = getPeriodSlotIds(assignment);
      setSlot1Id(id1 || '');
      setSlot2Id(id2 || '');
      setAddingForSlot(null);
      setNewStaffName('');
    }
  }, [currentShift, periodIndex]);

  if (!isOpen || !currentShift || periodIndex === null) return null;

  const shiftPeriods = getShiftPeriods(currentShift);
  const periodDef = shiftPeriods.find((p) => p.index === periodIndex) || shiftPeriods[periodIndex];
  if (!periodDef) return null;

  const activeStaff = database.staff.filter((s) => s.isActive);
  const staffMap = new Map(database.staff.map((s) => [s.id, s]));

  const handleSaveNewStaff = async () => {
    const clean = newStaffName.trim();
    if (!clean || !addingForSlot) return;
    setIsAddingStaff(true);
    try {
      const created = await addStaffMember({
        name: clean,
        role: newStaffRole,
        qualification: 'senior',
        isActive: true,
      });
      if (addingForSlot === 1) setSlot1Id(created.id);
      else setSlot2Id(created.id);
      setNewStaffName('');
      setAddingForSlot(null);
    } finally {
      setIsAddingStaff(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanReason = reason.trim() || 'تعديل يدوي مباشر';
    await updatePeriodAssignment(
      currentShift.id,
      periodIndex,
      slot1Id || null,
      slot2Id || null,
      cleanReason
    );
    onClose();
  };

  const previewSummary = getPeriodCoverageSummary(
    {
      periodIndex,
      slot1StaffId: slot1Id || null,
      slot2StaffId: slot2Id || null,
      nurseId: null,
      anesthetistId: null,
      nurseReason: '',
      anesthetistReason: '',
      isCovered: Boolean(slot1Id || slot2Id),
      hasConflict: false,
      conflictReason: null,
      isManualOverride: true,
    },
    staffMap
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl p-6 shadow-2xl max-w-lg w-full text-right max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Edit3 className="w-5 h-5 text-sky-600" />
            <h3 className="font-bold text-slate-900 text-sm">
              تعديل يدوي للفترة {periodIndex + 1} ({periodDef.label})
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mb-4 bg-slate-50 p-3 rounded-xl text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
          <span>التوقيت: {periodDef.displayTime}</span>
          <span className="font-bold text-slate-900">الخفارة رقم {currentShift.number}</span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Slot 1 Selection */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">المناوب الأول (تمريض أو تخدير):</label>
              <button
                type="button"
                onClick={() => {
                  setAddingForSlot((prev) => (prev === 1 ? null : 1));
                  setNewStaffRole('nurse');
                }}
                className="text-[11px] font-bold text-sky-700 hover:text-sky-900 flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{addingForSlot === 1 ? 'إلغاء الإضافة' : '+ إضافة موظف جديد لقائمة الكادر'}</span>
              </button>
            </div>
            <select
              value={slot1Id}
              onChange={(e) => {
                if (e.target.value === '__add_new__') {
                  setAddingForSlot(1);
                  setNewStaffRole('nurse');
                  return;
                }
                setSlot1Id(e.target.value);
              }}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
            >
              <option value="">-- شاغر (بدون مناوب) --</option>
              {activeStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({isNursingRole(s.role) ? 'تمريض' : 'تخدير'} — رصيد: {s.totalWorkHours}س)
                </option>
              ))}
              <option value="__add_new__">+ إضافة موظف جديد لقائمة الكادر...</option>
            </select>
          </div>

          {/* Slot 2 Selection */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">المناوب الثاني (تمريض أو تخدير):</label>
              <button
                type="button"
                onClick={() => {
                  setAddingForSlot((prev) => (prev === 2 ? null : 2));
                  setNewStaffRole('anesthetist');
                }}
                className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{addingForSlot === 2 ? 'إلغاء الإضافة' : '+ إضافة موظف جديد لقائمة الكادر'}</span>
              </button>
            </div>
            <select
              value={slot2Id}
              onChange={(e) => {
                if (e.target.value === '__add_new__') {
                  setAddingForSlot(2);
                  setNewStaffRole('anesthetist');
                  return;
                }
                setSlot2Id(e.target.value);
              }}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
            >
              <option value="">-- شاغر (بدون مناوب) --</option>
              {activeStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({isNursingRole(s.role) ? 'تمريض' : 'تخدير'} — رصيد: {s.totalWorkHours}س)
                </option>
              ))}
              <option value="__add_new__">+ إضافة موظف جديد لقائمة الكادر...</option>
            </select>
          </div>

          {/* Inline New Staff Form linked to Roster */}
          {addingForSlot !== null && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
              <div className="font-bold text-sky-950 text-xs flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-sky-600" />
                <span>
                  إضافة موظف جديد لقائمة الكادر وإدراجه في المناوب {addingForSlot === 1 ? 'الأول' : 'الثاني'}:
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  placeholder="الاسم الثلاثي أو المختصر للموظف..."
                  className="bg-white border border-sky-300 rounded-xl px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                />
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value as Role)}
                  className="bg-white border border-sky-300 rounded-xl px-3 py-2 text-xs font-bold focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                >
                  <option value="nurse">تمريض</option>
                  <option value="anesthetist">تخدير</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAddingForSlot(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold text-xs cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={!newStaffName.trim() || isAddingStaff}
                  onClick={handleSaveNewStaff}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isAddingStaff ? 'جارٍ الحفظ...' : 'إضافة للكادر وتعيين'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Live Combination Summary Badge */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <span className="text-slate-600 font-bold flex items-center gap-1.5">
              <Users className="w-4 h-4 text-slate-500" />
              <span>تشكيلة الفترة المختارة:</span>
            </span>
            <span
              className={`px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                previewSummary.variant === 'double'
                  ? 'bg-emerald-100 text-emerald-800'
                  : previewSummary.variant === 'single'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-rose-100 text-rose-800'
              }`}
            >
              {previewSummary.statusLabel} ({previewSummary.comboLabel})
            </span>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              ملاحظة / سبب التعديل اليدوي:
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="مثال: تبديل ودي بين الزملاء، تغطية ثنائي تمريض، فرد واحد..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-[11px] font-medium leading-relaxed">
            سيتم توثيق هذا التعديل وتحديث رصيد الساعات وجدول العلاجات وسجل التسليم والاستلام تلقائياً.
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold shadow-sm cursor-pointer"
            >
              حفظ التعديل في السجل
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
