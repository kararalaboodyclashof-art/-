import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { resolveShiftPairsWithLeaves } from '../utils/fairnessEngine';
import {
  UserX,
  UserCheck,
  HeartHandshake,
  ShieldAlert,
  Sparkles,
  Info,
  RotateCcw,
  PlusCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
} from 'lucide-react';

interface ShiftLeavesSectionProps {
  onOpenLeaveModal?: () => void;
}

export const ShiftLeavesSection: React.FC<ShiftLeavesSectionProps> = ({ onOpenLeaveModal }) => {
  const { currentShift, database, recordLeave, cancelLeave, isSupervisorMode, isReadOnlyMode } = useApp();
  const [quickReason, setQuickReason] = useState('إجازة اعتيادية مجدولة');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  if (!currentShift) return null;

  const currentLeaves = currentShift.leaves || [];
  const hasLeaves = currentLeaves.length > 0;
  const leaveEmployeeIds = new Set(currentLeaves.map((l) => l.employeeId));

  // Resolved teams and automatic allocations
  const resolution = resolveShiftPairsWithLeaves(database.staff, currentShift);
  const { intactPairs, temporaryPairs, supportStaff, excludedLeaveStaff } = resolution;

  // Available staff not yet on leave
  const activeStaff = database.staff.filter((s) => s.isActive);
  const presentStaff = activeStaff.filter((s) => !leaveEmployeeIds.has(s.id));

  const handleQuickAddLeave = async (staffId: string) => {
    if (isReadOnlyMode) return;
    await recordLeave(currentShift.id, staffId, 'annual', quickReason || 'إجازة اعتيادية مجدولة');
  };

  const handleCancelLeave = async (staffId: string) => {
    if (isReadOnlyMode) return;
    await cancelLeave(currentShift.id, staffId);
  };

  const handleClearAllLeaves = async () => {
    if (isReadOnlyMode) return;
    if (!confirmClearAll) {
      setConfirmClearAll(true);
      return;
    }
    for (const leave of currentLeaves) {
      await cancelLeave(currentShift.id, leave.employeeId);
    }
    setConfirmClearAll(false);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs transition-all space-y-4">
      {/* Header of Shift Leaves Box */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              hasLeaves ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {hasLeaves ? <UserX className="w-5 h-5" /> : <UserCheck className="w-5 h-5" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-black text-slate-900 text-sm">
                خانة الإجازات — الخفارة رقم {currentShift.number}
              </h3>
              {hasLeaves ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300">
                  <Sparkles className="w-3 h-3 text-amber-600" />
                  هيكلة تعويض الإجازات مفعّلة ({currentLeaves.length} مجاز)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-900 border border-emerald-300">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  الكادر كامل (10/10) • التقسيم العادل القياسي
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {hasLeaves
                ? 'تم استبعاد المجازين تلقائياً، ودمج الشركاء في تيم مؤقت، وتحويل الكادر الفائض لكادر الإسناد للطوارئ.'
                : 'لا يوجد مجازين في هذه الخفارة — يعمل النظام بالتقسيم العادل القياسي (4 ساعات لكل تيم، وساعتان للفترة الحرجة 4-6 صباحاً).'}
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasLeaves && !isReadOnlyMode && (
            confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleClearAllLeaves}
                  className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs transition cursor-pointer"
                >
                  تأكيد إلغاء الكل
                </button>
                <button
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-slate-600 font-bold text-xs hover:bg-slate-100 cursor-pointer"
                >
                  تراجع
                </button>
              </div>
            ) : (
              <button
                onClick={handleClearAllLeaves}
                className="px-3 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-bold text-xs transition flex items-center gap-1 cursor-pointer"
                title="إعادة كافة المجازين للجدول واستعادة الكادر الكامل"
              >
                <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                <span>إلغاء كافة الإجازات (إعادة الكادر كاملاً)</span>
              </button>
            )
          )}

          {!isReadOnlyMode && onOpenLeaveModal && (
            <button
              onClick={onOpenLeaveModal}
              className="px-3.5 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white font-bold text-xs transition flex items-center gap-1.5 shadow-xs cursor-pointer"
              title="تسجيل إجازة بمبرر رسمي وإعادة جدولة الخفارة"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>تسجيل إجازة بمبرر رسمي</span>
            </button>
          )}
        </div>
      </div>

      {/* State A: NO LEAVES (لا يوجد مجازين) */}
      {!hasLeaves ? (
        <div className="space-y-3">
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-emerald-900 mb-0.5">
                نظام التقسيم العادل القياسي قيد التشغيل:
              </p>
              <p className="text-emerald-800 text-[11px] leading-relaxed">
                نظراً لعدم وجود مجازين، يتم الالتزام الصارم بالتقسيم العادل المعتمد:
                <strong> 4 ساعات عمل لكل تيم (ثنائي ثابت)</strong> مقسمة على فترتين غير متتاليتين مع 6 إلى 8 ساعات راحة بينهما،
                ما عدا <strong>تيم واحد فقط مناوبته ساعتان فقط في الفترة الحرجة الوحيدة (من 4:00ص إلى 6:00ص)</strong> بنظام التدوير العادل بين الخفارات.
              </p>
            </div>
          </div>

          {/* Quick interactive staff toggles to mark someone on leave */}
          {!isReadOnlyMode && (
            <div className="pt-2">
              <span className="text-xs font-bold text-slate-700 block mb-2">
                لتسجيل موظف مجاز في هذه الخفارة وتفعيل هيكلة التعويض التلقائي، اضغط على اسمه أدناه:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {activeStaff.map((staff) => (
                  <button
                    key={staff.id}
                    onClick={() => handleQuickAddLeave(staff.id)}
                    className="p-2.5 rounded-xl border border-slate-200 hover:border-rose-400 hover:bg-rose-50/60 bg-slate-50/60 text-right transition group cursor-pointer"
                    title={`تسجيل إجازة لـ ${staff.name} واستبعاده تلقائياً`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] font-bold text-slate-400 group-hover:text-rose-600">
                        {staff.role === 'nurse' ? '🩺 تمريض' : '💉 تخدير'}
                      </span>
                      <span className="text-[10px] font-bold text-slate-400 group-hover:text-rose-700 bg-white px-1 rounded border border-slate-200">
                        + إجازة
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 text-xs truncate group-hover:text-rose-900">
                      {staff.name}
                    </div>
                    {staff.pairedWithName && (
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        شريك: {staff.pairedWithName}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* State B: LEAVES REGISTERED (تم تحديد مجازين) */
        <div className="space-y-4">
          {/* Notice of active auto-balancing */}
          <div className="bg-amber-50/80 border border-amber-300 rounded-xl p-3 text-xs text-amber-950 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-900 mb-0.5">
                تم تفعيل نظام استبعاد المجازين والدمج التلقائي للشركاء:
              </p>
              <p className="text-amber-800 text-[11px] leading-relaxed">
                استناداً للقواعد المعتمدة، تم استبعاد الموظفين المجازين تلقائياً من جدول الخفارة وتوزيع الساعات،
                مع دمج الشركاء الذين غاب رفقاؤهم في <strong>«تيم مؤقت (تعويض إجازة)»</strong> ليعملا ككتلة واحدة في الجدول،
                وتحويل أي كادر فردي فائض إلى <strong>«كادر الإسناد للطوارئ»</strong>.
              </p>
            </div>
          </div>

          {/* Excluded On-Leave Staff List */}
          <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-3.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                <UserX className="w-4 h-4 text-rose-600" />
                الموظفون الحاصلون على إجازة في هذه الخفارة (مستبعدون تلقائياً: {currentLeaves.length}):
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {currentLeaves.map((leave) => {
                const staff = database.staff.find((s) => s.id === leave.employeeId);
                return (
                  <div
                    key={leave.employeeId}
                    className="bg-white p-2.5 rounded-xl border border-rose-200 flex items-center justify-between gap-2 text-xs shadow-2xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-1">
                        <span>{staff?.name || leave.employeeId}</span>
                        <span className="text-[10px] text-rose-700 font-semibold bg-rose-100 px-1.5 py-0.2 rounded">
                          {staff?.role === 'nurse' ? 'تمريض' : 'تخدير'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {leave.reason || 'إجازة مجدولة'}
                      </div>
                    </div>

                    {!isReadOnlyMode && (
                      <button
                        onClick={() => handleCancelLeave(leave.employeeId)}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition shrink-0 cursor-pointer"
                        title="إلغاء الإجازة وإعادة الموظف فوراً للجدول"
                      >
                        إلغاء الإجازة
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dynamic Automatic Balancing Output Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Temporary Teams Formed */}
            <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50/50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                  <HeartHandshake className="w-4 h-4 text-amber-700" />
                  الدمج التلقائي للشركاء (تيم مؤقت: تعويض إجازة):
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">
                  {temporaryPairs.length} تيم مؤقت
                </span>
              </div>

              {temporaryPairs.length > 0 ? (
                <div className="space-y-2">
                  {temporaryPairs.map((tp) => (
                    <div
                      key={tp.pairId}
                      className="bg-white p-2.5 rounded-xl border border-amber-200 text-xs shadow-2xs"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-black text-slate-900">{tp.alias}</span>
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.2 rounded">
                          كتلة واحدة بالجدول
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 flex items-center gap-2">
                        <span>🩺 {tp.nurse.name}</span>
                        <span className="text-slate-300">•</span>
                        <span>💉 {tp.anesthetist.name}</span>
                      </div>
                      <div className="text-[10px] text-amber-700 mt-1">
                        {tp.temporaryReason}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-2 text-center text-xs text-amber-800/80 bg-white/60 rounded-lg">
                  لم تتطلب الإجازات تشكيل تيم مؤقت (إما غياب ثنائي بالكامل أو الكادر المتبقي متوازن).
                </div>
              )}
            </div>

            {/* Support Staff Squad */}
            <div className="p-3.5 rounded-xl border border-blue-300 bg-blue-50/50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-blue-950 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-blue-700" />
                  المحولون إلى كادر الإسناد الاحتياطي للطوارئ:
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-200 text-blue-900">
                  {supportStaff.length} موظف إسناد
                </span>
              </div>

              {supportStaff.length > 0 ? (
                <div className="space-y-2">
                  {supportStaff.map((sup) => (
                    <div
                      key={sup.id}
                      className="bg-white p-2.5 rounded-xl border border-blue-200 text-xs flex items-center justify-between shadow-2xs"
                    >
                      <div>
                        <div className="font-black text-slate-900 flex items-center gap-1.5">
                          <span>{sup.name}</span>
                          <span className="text-[10px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.2 rounded">
                            {sup.role === 'nurse' ? 'تمريض' : 'تخدير'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          تم تحويله للإسناد الاحتياطي لعدم توفر شريك مقابل في هذه الخفارة
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-100 text-blue-800">
                        احتياطي طوارئ
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-2 text-center text-xs text-blue-800/80 bg-white/60 rounded-lg">
                  كافة الكوادر الحاضرة مدمجة في ثنائيات عاملة بالجدول، ولا يوجد كادر فائض محول للإسناد.
                </div>
              )}
            </div>
          </div>

          {/* Quick add more staff to leaves */}
          {!isReadOnlyMode && presentStaff.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <span className="text-xs font-bold text-slate-600 block mb-1.5">
                تحديد موظف آخر لإضافته للإجازات:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {presentStaff.map((staff) => (
                  <button
                    key={staff.id}
                    onClick={() => handleQuickAddLeave(staff.id)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-rose-50 hover:border-rose-300 text-xs font-semibold text-slate-700 hover:text-rose-800 transition flex items-center gap-1 cursor-pointer"
                  >
                    <span>+ {staff.name}</span>
                    <span className="text-[10px] text-slate-400">({staff.role === 'nurse' ? 'تمريض' : 'تخدير'})</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
