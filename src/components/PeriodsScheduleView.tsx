import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  getShiftPeriods,
  createPresetPeriods,
  buildPeriodDefinition,
  buildPeriodsForTimeRange,
  rebasePeriodsStartTime,
  getPeriodSlotIds,
  getPeriodCoverageSummary,
  isNursingRole,
} from '../utils/fairnessEngine';
import { resolveDoseStaffTag } from '../utils/medicationScheduler';
import { formatTime12h, computePeriodDurationHours, parseTimeComponents } from '../utils/timeUtils';
import { PeriodDefinition, Role, ShiftScheduleMode } from '../types';
import { ShiftLeavesSection } from './ShiftLeavesSection';
import { TimePicker12h } from './TimePicker12h';
import {
  Clock,
  Moon,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Info,
  Edit3,
  ShieldCheck,
  Lock,
  Pill,
  HeartHandshake,
  Sliders,
  Plus,
  Trash2,
  RotateCcw,
  Save,
  UserPlus,
  Check,
} from 'lucide-react';

interface PeriodsScheduleViewProps {
  onOpenManualOverride: (periodIndex: number) => void;
  onOpenEmergencyModal: () => void;
  onOpenLeaveModal?: () => void;
}

export const PeriodsScheduleView: React.FC<PeriodsScheduleViewProps> = ({
  onOpenManualOverride,
  onOpenLeaveModal,
}) => {
  const {
    currentShift,
    database,
    runSmartSchedulerForShift,
    quickUpdatePeriodAssignment,
    addAndAssignStaffMember,
    updateShiftCustomPeriods,
    applyShiftScheduleMode,
    isSupervisorMode,
    isReadOnlyMode,
    setActiveView,
  } = useApp();

  const shiftPeriods = getShiftPeriods(currentShift);

  const detectShiftMode = (): ShiftScheduleMode => {
    if (currentShift?.scheduleMode) return currentShift.scheduleMode;
    const firstS = formatTime12h(shiftPeriods[0]?.startTime || currentShift?.startTime || '2:00م');
    const lastE = formatTime12h(shiftPeriods[shiftPeriods.length - 1]?.endTime || currentShift?.endTime || '8:00ص');
    if (firstS === '8:00ص' && lastE === '2:00م') return 'friday_6h';
    if (firstS === '2:00م' && lastE === '8:00ص') return 'regular_18h';
    return 'custom_emergency';
  };

  // Custom period builder state
  const [showPeriodEditor, setShowPeriodEditor] = useState(false);
  const [draftPeriods, setDraftPeriods] = useState<PeriodDefinition[]>(shiftPeriods);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);

  // 3 Quick Schedule Modes state
  const [selectedModeUI, setSelectedModeUI] = useState<ShiftScheduleMode>(detectShiftMode());
  const [customEntryTime, setCustomEntryTime] = useState<string>(
    formatTime12h(currentShift?.startTime || shiftPeriods[0]?.startTime || '8:00ص')
  );
  const [customExitTime, setCustomExitTime] = useState<string>(
    formatTime12h(currentShift?.endTime || shiftPeriods[shiftPeriods.length - 1]?.endTime || '4:00م')
  );
  const [customSplitCount, setCustomSplitCount] = useState<'auto' | number>('auto');

  // Inline "Add New Staff Member to Roster" state per period & slot
  const [addStaffState, setAddStaffState] = useState<{
    periodIndex: number;
    slot: 1 | 2;
    name: string;
    role: Role;
  } | null>(null);

  useEffect(() => {
    const nextPeriods = getShiftPeriods(currentShift);
    setDraftPeriods(nextPeriods);
    setSelectedModeUI(detectShiftMode());
    if (currentShift) {
      setCustomEntryTime(formatTime12h(currentShift.startTime || nextPeriods[0]?.startTime || '8:00ص'));
      setCustomExitTime(
        formatTime12h(currentShift.endTime || nextPeriods[nextPeriods.length - 1]?.endTime || '4:00م')
      );
    }
  }, [currentShift?.id, currentShift?.customPeriods, currentShift?.scheduleMode, currentShift?.startTime, currentShift?.endTime]);

  if (!currentShift) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-500 font-bold">يرجى اختيار خفارة من الأعلى</p>
      </div>
    );
  }

  const staffMap = new Map(database.staff.map((s) => [s.id, s]));
  const activeStaff = database.staff.filter((s) => s.isActive);

  const firstPeriod = shiftPeriods[0];
  const lastPeriod = shiftPeriods[shiftPeriods.length - 1];
  const currentStartTime12h = formatTime12h(firstPeriod?.startTime || currentShift.startTime || '2:00م');
  const currentEndTime12h = formatTime12h(lastPeriod?.endTime || currentShift.endTime || '8:00ص');
  const activeMode = detectShiftMode();
  const isSameDaySpan = (() => {
    const s = parseTimeComponents(currentStartTime12h);
    const e = parseTimeComponents(currentEndTime12h);
    return e.hour24 * 60 + e.minute > s.hour24 * 60 + s.minute;
  })();
  const totalShiftHours = parseFloat(
    shiftPeriods.reduce((sum, p) => sum + (p.totalDurationHours || 0), 0).toFixed(2)
  );
  const customRangeHours = computePeriodDurationHours(customEntryTime, customExitTime);

  const handleSelectQuickMode = async (mode: ShiftScheduleMode) => {
    setSelectedModeUI(mode);
    if (mode === 'regular_18h') {
      await applyShiftScheduleMode(currentShift.id, 'regular_18h');
      setEditorNotice('تم تفعيل النظام الاعتيادي (18 ساعة: من 2:00م إلى 8:00ص اليوم التالي) وتوليد الفترات مع قابلية التعديل اليدوي.');
      setTimeout(() => setEditorNotice(null), 5000);
    } else if (mode === 'friday_6h') {
      await applyShiftScheduleMode(currentShift.id, 'friday_6h');
      setEditorNotice('تم تفعيل نظام يوم الجمعة (6 ساعات: من 8:00ص إلى 2:00م نفس اليوم) وتوليد الفترات وتحديث ربط العلاجات.');
      setTimeout(() => setEditorNotice(null), 5000);
    } else {
      // Reveal custom entry/exit panel without overwriting until user confirms, or prefill sensible range
      setEditorNotice(null);
    }
  };

  const handleApplyCustomEmergencyMode = async () => {
    const entry12 = formatTime12h(customEntryTime);
    const exit12 = formatTime12h(customExitTime);
    const countArg = customSplitCount === 'auto' ? undefined : customSplitCount;
    await applyShiftScheduleMode(currentShift.id, 'custom_emergency', entry12, exit12, countArg);
    setSelectedModeUI('custom_emergency');
    setEditorNotice(
      `تم تفعيل النظام المخصص / الطارئ (من ${entry12} إلى ${exit12} • ${computePeriodDurationHours(entry12, exit12)} ساعة) وتوليد الفترات وربط العلاجات تلقائياً.`
    );
    setTimeout(() => setEditorNotice(null), 5500);
  };

  // Custom Period Editor handlers
  const handleApplyPreset = (preset: 'standard_9' | 'split_6' | 'split_4' | 'intensive_3') => {
    const anchorStart = formatTime12h(draftPeriods[0]?.startTime || currentStartTime12h || '2:00م');
    setDraftPeriods(createPresetPeriods(preset, anchorStart));
  };

  const handleRebaseDraftStart = (newStart: string) => {
    setDraftPeriods((prev) => rebasePeriodsStartTime(prev, newStart));
  };

  const handleDraftFieldChange = (
    idx: number,
    field: 'label' | 'startTime' | 'endTime',
    value: string
  ) => {
    setDraftPeriods((prev) =>
      prev.map((p, i) => {
        if (i !== idx) return p;
        const nextLabel = field === 'label' ? value : p.label;
        const nextStart = field === 'startTime' ? value : p.startTime;
        const nextEnd = field === 'endTime' ? value : p.endTime;
        return buildPeriodDefinition(i, nextLabel, nextStart, nextEnd);
      })
    );
  };

  const handleAddDraftPeriod = () => {
    const last = draftPeriods[draftPeriods.length - 1];
    const start = last ? last.endTime : '2:00م';
    const nextIdx = draftPeriods.length;
    const newPeriod = buildPeriodDefinition(
      nextIdx,
      `الفترة ${nextIdx + 1}`,
      start,
      '8:00ص'
    );
    setDraftPeriods([...draftPeriods, newPeriod]);
  };

  const handleRemoveDraftPeriod = (idx: number) => {
    if (draftPeriods.length <= 1) return;
    const next = draftPeriods
      .filter((_, i) => i !== idx)
      .map((p, i) => buildPeriodDefinition(i, p.label, p.startTime, p.endTime));
    setDraftPeriods(next);
  };

  const handleSaveCustomPeriods = async () => {
    if (draftPeriods.length === 0) return;
    await updateShiftCustomPeriods(currentShift.id, draftPeriods);
    setEditorNotice(`تم حفظ وتطبيق ${draftPeriods.length} فترات مخصصة بنجاح ومزامنة الجدول والعلاجات.`);
    setShowPeriodEditor(false);
    setTimeout(() => setEditorNotice(null), 5000);
  };

  const handleAddAndAssign = async () => {
    if (!addStaffState || !addStaffState.name.trim()) return;
    const { periodIndex, slot, name, role } = addStaffState;
    const created = await addAndAssignStaffMember(currentShift.id, periodIndex, slot, name, role);
    if (created) {
      setEditorNotice(`تمت إضافة "${created.name}" لقائمة الكادر وإسناده مباشرة في الفترة ${periodIndex + 1}.`);
      setTimeout(() => setEditorNotice(null), 4000);
    }
    setAddStaffState(null);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h2 className="text-lg font-black text-slate-900">
              جدول الفترات ({shiftPeriods.length} فترات) — الخفارة رقم {currentShift.number}
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-bold">
              {totalShiftHours} ساعة (من {currentStartTime12h} إلى {currentEndTime12h} • {isSameDaySpan ? 'نفس اليوم' : 'اليوم التالي'})
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                activeMode === 'regular_18h'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : activeMode === 'friday_6h'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-purple-100 text-purple-800 border-purple-200'
              }`}
            >
              {activeMode === 'regular_18h'
                ? 'النظام الاعتيادي (18 ساعة)'
                : activeMode === 'friday_6h'
                ? 'نظام يوم الجمعة (6 ساعات)'
                : 'نظام مخصص / طارئ'}
            </span>
          </div>
          <p className="text-xs text-slate-500 font-medium">
            التخصيص مفتوح بالكامل: يمكنك اختيار أحد الأوضاع السريعة أو تعديل عدد الفترات وأوقاتها بنظام 12 ساعة (ص/م) وتبديل أسماء الكادر مباشرة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isReadOnlyMode ? (
            <>
              <button
                onClick={() => setShowPeriodEditor((v) => !v)}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-xs border transition cursor-pointer ${
                  showPeriodEditor
                    ? 'bg-purple-600 text-white border-purple-600 shadow-sm'
                    : 'bg-purple-50 hover:bg-purple-100 text-purple-900 border-purple-200'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>{showPeriodEditor ? 'إغلاق مخصص الفترات' : 'تخصيص الفترات والأوقات بحرية'}</span>
              </button>

              <button
                onClick={() => runSmartSchedulerForShift(currentShift.id)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-sm transition cursor-pointer"
                title="يوزع الفترات غير المعدلة يدوياً فقط ويحافظ على كافة التعديلات اليدوية"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>التوزيع الذكي العادل (كمساعد)</span>
              </button>

              {currentShift.assignments.some((a) => a.isManualOverride) && (
                <button
                  type="button"
                  onClick={() =>
                    runSmartSchedulerForShift(
                      currentShift.id,
                      'إعادة توزيع شاملة لكافة الفترات مع تصفير التعديلات اليدوية',
                      { overwriteManual: true }
                    )
                  }
                  className="flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-200 transition cursor-pointer"
                  title="إعادة التوزيع التلقائي لكافة الفترات بما فيها المعدلة يدوياً"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة توزيع الكل</span>
                </button>
              )}
            </>
          ) : (
            <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-300 font-bold text-xs">
              <Lock className="w-3.5 h-3.5 text-amber-600" />
              <span>وضع العرض فقط (التعديل مقفل)</span>
            </span>
          )}
        </div>
      </div>

      {/* 3 Quick Schedule Modes Selector Bar (12h ص / م only) */}
      {!isReadOnlyMode && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-xs border border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-black text-slate-900">
                  أوضاع جدول الفترات السريعة (نظام 12 ساعة ص / م حصراً)
                </div>
                <div className="text-[11px] text-slate-500 font-medium">
                  اختر نظام الدوام لضبط أوقات البداية والنهاية وتوليد الفترات تلقائياً مع إبقاء حرية التعديل اليدوي للفترات والأسماء.
                </div>
              </div>
            </div>
            <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg self-start sm:self-auto">
              النطاق النشط: من {currentStartTime12h} إلى {currentEndTime12h}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Mode 1: Regular 18h */}
            <button
              type="button"
              onClick={() => handleSelectQuickMode('regular_18h')}
              className={`text-right p-3.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                selectedModeUI === 'regular_18h'
                  ? 'border-sky-600 bg-sky-50/80 shadow-xs'
                  : 'border-slate-200 bg-slate-50/50 hover:border-sky-300 hover:bg-sky-50/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-900">
                  1. النظام الاعتيادي (18 ساعة)
                </span>
                {activeMode === 'regular_18h' && (
                  <span className="px-2 py-0.5 rounded-md bg-sky-600 text-white text-[10px] font-bold">
                    مفعل
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold text-sky-800">
                من 2:00م إلى 8:00ص (اليوم التالي)
              </div>
              <div className="text-[10px] text-slate-500 font-medium">
                يولّد فترات الخفارة الاعتيادية ضمن 18 ساعة تلقائياً.
              </div>
            </button>

            {/* Mode 2: Friday 6h */}
            <button
              type="button"
              onClick={() => handleSelectQuickMode('friday_6h')}
              className={`text-right p-3.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                selectedModeUI === 'friday_6h'
                  ? 'border-amber-600 bg-amber-50/80 shadow-xs'
                  : 'border-slate-200 bg-slate-50/50 hover:border-amber-300 hover:bg-amber-50/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-900">
                  2. نظام يوم الجمعة (6 ساعات)
                </span>
                {activeMode === 'friday_6h' && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-600 text-white text-[10px] font-bold">
                    مفعل
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold text-amber-800">
                من 8:00ص إلى 2:00م (نفس اليوم)
              </div>
              <div className="text-[10px] text-slate-500 font-medium">
                يولّد فترات دوام الجمعة (6 ساعات) في نفس اليوم تلقائياً.
              </div>
            </button>

            {/* Mode 3: Custom / Emergency */}
            <button
              type="button"
              onClick={() => handleSelectQuickMode('custom_emergency')}
              className={`text-right p-3.5 rounded-xl border-2 transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                selectedModeUI === 'custom_emergency'
                  ? 'border-purple-600 bg-purple-50/80 shadow-xs'
                  : 'border-slate-200 bg-slate-50/50 hover:border-purple-300 hover:bg-purple-50/30'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-900">
                  3. نظام مخصص / طارئ
                </span>
                {activeMode === 'custom_emergency' && (
                  <span className="px-2 py-0.5 rounded-md bg-purple-600 text-white text-[10px] font-bold">
                    مفعل
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold text-purple-800">
                تحديد وقت الدخول والخروج يدوياً
              </div>
              <div className="text-[10px] text-slate-500 font-medium">
                بناء الفترات وربط العلاجات المتكررة ضمن نطاقك المحدد.
              </div>
            </button>
          </div>

          {/* Custom / Emergency Entry & Exit Panel */}
          {selectedModeUI === 'custom_emergency' && (
            <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-black text-purple-950">
                  ضبط وقت الدخول والخروج المخصص (توقيت 12 ساعة ص / م):
                </span>
                <span className="text-[11px] font-bold text-purple-900 bg-white px-2.5 py-1 rounded-lg border border-purple-200">
                  إجمالي النطاق المحدد: {customRangeHours} ساعة (من {formatTime12h(customEntryTime)} إلى {formatTime12h(customExitTime)})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 bg-white border border-purple-200 rounded-xl px-3 py-1.5">
                  <span className="text-xs font-black text-slate-700">وقت الدخول:</span>
                  <TimePicker12h
                    compact
                    value={customEntryTime}
                    onChange={(val) => setCustomEntryTime(val)}
                  />
                </div>

                <div className="flex items-center gap-2 bg-white border border-purple-200 rounded-xl px-3 py-1.5">
                  <span className="text-xs font-black text-slate-700">وقت الخروج:</span>
                  <TimePicker12h
                    compact
                    value={customExitTime}
                    onChange={(val) => setCustomExitTime(val)}
                  />
                </div>

                <div className="flex items-center gap-2 bg-white border border-purple-200 rounded-xl px-3 py-1.5">
                  <span className="text-xs font-black text-slate-700">عدد الفترات:</span>
                  <select
                    value={customSplitCount}
                    onChange={(e) =>
                      setCustomSplitCount(
                        e.target.value === 'auto' ? 'auto' : Number(e.target.value)
                      )
                    }
                    className="bg-transparent text-xs font-bold text-purple-900 focus:outline-hidden cursor-pointer"
                  >
                    <option value="auto">تلقائي (تقارب ساعتين)</option>
                    {[1, 2, 3, 4, 5, 6, 8, 9].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'فترة' : n === 2 ? 'فترتان' : 'فترات'}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleApplyCustomEmergencyMode}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-xs transition cursor-pointer mr-auto"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>تطبيق النطاق وتوليد الفترات</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {editorNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 font-bold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{editorNotice}</span>
          </span>
          <button onClick={() => setEditorNotice(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Open Custom Periods Builder */}
      {showPeriodEditor && !isReadOnlyMode && (
        <div className="bg-white rounded-2xl p-5 border-2 border-purple-300 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                <Sliders className="w-4 h-4 text-purple-600" />
                <span>تخصيص عدد الفترات وأوقات البداية والنهاية (نظام 12 ساعة ص / م)</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                اختر قالباً جاهزاً أو أضف/احذف وعدّل أي فترة بحرية تامة، وسيتم إعادة ربط العلاجات وجدول المناوبة تلقائياً.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  setDraftPeriods(
                    buildPeriodsForTimeRange(
                      currentStartTime12h,
                      currentEndTime12h,
                      draftPeriods.length
                    )
                  )
                }
                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 font-bold cursor-pointer"
              >
                تقسيم ({draftPeriods.length}) فترات ضمن {currentStartTime12h} - {currentEndTime12h}
              </button>
              <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1">
                <span className="font-bold text-slate-600">بداية الخفارة:</span>
                <TimePicker12h
                  compact
                  value={draftPeriods[0]?.startTime || currentStartTime12h}
                  onChange={(val) => handleRebaseDraftStart(val)}
                />
              </div>
              <button
                type="button"
                onClick={() => handleApplyPreset('standard_9')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold cursor-pointer"
              >
                9 فترات (ساعتان)
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('split_6')}
                className="px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-bold cursor-pointer"
              >
                6 فترات (3 ساعات)
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('split_4')}
                className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold cursor-pointer"
              >
                4 فترات (4.5 ساعات)
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset('intensive_3')}
                className="px-2.5 py-1.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 font-bold cursor-pointer"
              >
                3 فترات (6 ساعات)
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {draftPeriods.map((p, idx) => (
              <div
                key={idx}
                className="flex flex-col xl:flex-row xl:items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
              >
                <div className="flex items-center gap-2 xl:w-64 shrink-0">
                  <span className="w-6 h-6 rounded-lg bg-slate-900 text-white font-black text-xs flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={p.label}
                    onChange={(e) => handleDraftFieldChange(idx, 'label', e.target.value)}
                    placeholder={`اسم الفترة ${idx + 1}`}
                    className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-600">من:</span>
                    <TimePicker12h
                      compact
                      value={p.startTime}
                      onChange={(val) => handleDraftFieldChange(idx, 'startTime', val)}
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-600">إلى:</span>
                    <TimePicker12h
                      compact
                      value={p.endTime}
                      onChange={(val) => handleDraftFieldChange(idx, 'endTime', val)}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between xl:justify-end gap-2 shrink-0">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-bold text-slate-700">
                      {p.totalDurationHours} ساعة
                    </span>
                    {p.criticalHours > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-purple-100 text-purple-900 font-bold">
                        🌙 تشمل الحرجة ({p.criticalHours}س)
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={draftPeriods.length <= 1}
                    onClick={() => handleRemoveDraftPeriod(idx)}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                    title="حذف هذه الفترة"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleAddDraftPeriod}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة فترة جديدة</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleApplyPreset('standard_9')}
                className="flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>الافتراضي (9 فترات)</span>
              </button>
              <button
                type="button"
                onClick={handleSaveCustomPeriods}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>حفظ وتطبيق الفترات ({draftPeriods.length})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rules & Invariants Notice */}
      <div className="bg-sky-50/60 border border-sky-200 rounded-2xl p-4 text-xs text-sky-900 font-medium flex items-start gap-3">
        <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-sky-950">قواعد التوزيع والتسليم والاستلام المعتمدة (توقيت 12 ساعة ص / م):</p>
          <ul className="list-disc list-inside space-y-0.5 text-sky-800 text-[11px]">
            <li>
              <strong>توحيد ثنائي التسليم والاستلام:</strong> الثنائي المستلم للخفارة في الفترة الأولى ({firstPeriod?.displayTime || '2:00م - 4:00م'}) هو{' '}
              <strong>نفسه الثنائي المسلم للخفارة</strong> في الفترة الأخيرة ({lastPeriod?.displayTime || '6:00ص - 8:00ص'}) لضمان وحدة الإشراف من البداية حتى النهاية.
            </li>
            <li>
              <strong>الفترة الحرجة الوحيدة (4:00ص — 6:00ص):</strong> يُلزم بها حصرياً الثنائي التعويضي (ساعتان) مع التدوير التلقائي العادل بين الخفارات.
            </li>
            <li>
              <strong>مرونة التعديل والتعيين من قائمة الكادر:</strong> يمكنك اختيار أي تشكيلة لكل فترة من القائمة المنسدلة (ممرض + مخدر، ممرض + ممرض، مخدر + مخدر، فرد واحد، أو تركها شاغرة)، كما يمكنك إضافة موظف جديد مباشرة إلى القائمة.
            </li>
          </ul>
        </div>
      </div>

      {/* Dedicated Shift Leaves Section (خانة الإجازات) */}
      <ShiftLeavesSection onOpenLeaveModal={onOpenLeaveModal} />

      {/* Periods Cards */}
      <div className="space-y-3">
        {shiftPeriods.map((def) => {
          const assignment = currentShift.assignments.find((a) => a.periodIndex === def.index);
          const [slot1Id, slot2Id] = getPeriodSlotIds(assignment);
          const slot1Staff = slot1Id ? staffMap.get(slot1Id) || null : null;
          const slot2Staff = slot2Id ? staffMap.get(slot2Id) || null : null;
          const coverage = getPeriodCoverageSummary(assignment, staffMap);

          const isCritical = def.criticalHours > 0;
          const hasConflict = assignment?.hasConflict ?? false;
          const isFirst = def.index === 0;
          const isLast = def.index === shiftPeriods.length - 1 && shiftPeriods.length > 1;
          const isPair = Boolean(
            slot1Staff &&
              slot2Staff &&
              (assignment?.pairId ||
                assignment?.pairName ||
                slot1Staff.pairedWithId === slot2Staff.id ||
                slot2Staff.pairedWithId === slot1Staff.id)
          );
          const pairDisplayName =
            assignment?.pairName ||
            (isPair && slot1Staff && slot2Staff ? `ثنائي ${slot1Staff.name} & ${slot2Staff.name}` : null);
          const isTemporary = assignment?.isTemporaryPair || assignment?.pairName?.includes('مؤقت');

          const isAddingSlot1 = addStaffState?.periodIndex === def.index && addStaffState?.slot === 1;
          const isAddingSlot2 = addStaffState?.periodIndex === def.index && addStaffState?.slot === 2;

          return (
            <div
              key={def.index}
              className={`bg-white rounded-2xl p-5 border transition-all ${
                isCritical
                  ? 'border-purple-300 bg-gradient-to-l from-purple-50/40 to-white shadow-xs'
                  : isTemporary
                  ? 'border-amber-300 bg-gradient-to-l from-amber-50/30 to-white'
                  : isFirst
                  ? 'border-emerald-300 bg-gradient-to-l from-emerald-50/30 to-white'
                  : isLast
                  ? 'border-blue-300 bg-gradient-to-l from-blue-50/30 to-white'
                  : isPair
                  ? 'border-pink-300 bg-gradient-to-l from-pink-50/20 to-white'
                  : 'border-slate-200'
              } shadow-2xs hover:shadow-xs`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                {/* Period Badge & Times */}
                <div className="lg:w-72 shrink-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="w-7 h-7 rounded-xl bg-slate-900 text-white font-black text-xs flex items-center justify-center">
                      {def.index + 1}
                    </span>
                    <h3 className="font-black text-slate-900 text-sm">{def.label}</h3>

                    {isPair && pairDisplayName && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                          isTemporary
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : 'bg-pink-100 text-pink-800 border-pink-200'
                        }`}
                      >
                        <HeartHandshake className="w-3 h-3 text-pink-600" />
                        {pairDisplayName}
                      </span>
                    )}

                    {isTemporary && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[9px] font-black border border-amber-300">
                        تيم مؤقت (تعويض إجازة)
                      </span>
                    )}

                    {isFirst && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-300">
                        <ShieldCheck className="w-3 h-3 text-emerald-600" />
                        المستلم أول الخفارة ({formatTime12h(def.startTime)})
                      </span>
                    )}

                    {isLast && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold border border-blue-300">
                        <ShieldCheck className="w-3 h-3 text-blue-600" />
                        المسلم آخر الخفارة ({formatTime12h(def.endTime)})
                      </span>
                    )}

                    {isCritical && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-900 text-[10px] font-black border border-purple-300 shadow-2xs">
                        <Moon className="w-3 h-3 text-purple-600" />
                        الفترة الحرجة الوحيدة ({def.criticalHours} س)
                      </span>
                    )}

                    {assignment?.isManualOverride && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold border border-slate-300">
                        <Edit3 className="w-2.5 h-2.5 text-slate-500" />
                        تعديل يدوي محفوظ
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-slate-500 font-bold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{def.displayTime}</span>
                    <span className="text-[10px] text-slate-400">({def.totalDurationHours} ساعة)</span>
                  </div>
                </div>

                {/* Flexible Slot 1 Dropdown Box (Registered Staff Roster) */}
                <div className="flex-1 bg-slate-50 rounded-xl p-3 border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-slate-500">المناوب الأول:</span>
                    <div className="flex items-center gap-1.5">
                      {slot1Staff && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                            isNursingRole(slot1Staff.role)
                              ? 'text-sky-700 bg-sky-100'
                              : 'text-indigo-700 bg-indigo-100'
                          }`}
                        >
                          {isNursingRole(slot1Staff.role) ? 'تمريض' : 'تخدير'}
                        </span>
                      )}
                      {!isReadOnlyMode && (
                        <button
                          type="button"
                          onClick={() =>
                            setAddStaffState(
                              isAddingSlot1
                                ? null
                                : { periodIndex: def.index, slot: 1, name: '', role: 'nurse' }
                            )
                          }
                          className="text-[10px] font-bold text-sky-700 hover:text-sky-950 flex items-center gap-0.5 cursor-pointer"
                          title="إضافة موظف جديد لقائمة الكادر وإسناده هنا"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>{isAddingSlot1 ? 'إلغاء' : '+ إضافة موظف'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isAddingSlot1 && !isReadOnlyMode ? (
                    <div className="space-y-1.5 bg-white p-2 rounded-lg border border-sky-200">
                      <input
                        type="text"
                        value={addStaffState.name}
                        onChange={(e) =>
                          setAddStaffState((prev) => (prev ? { ...prev, name: e.target.value } : null))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddAndAssign();
                          }
                        }}
                        placeholder="اسم الموظف الجديد..."
                        className="w-full bg-slate-50 border border-sky-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-sky-500"
                      />
                      <div className="flex items-center gap-1.5">
                        <select
                          value={addStaffState.role}
                          onChange={(e) =>
                            setAddStaffState((prev) =>
                              prev ? { ...prev, role: e.target.value as Role } : null
                            )
                          }
                          className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800"
                        >
                          <option value="nurse">تمريض</option>
                          <option value="anesthetist">تخدير</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleAddAndAssign}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 cursor-pointer flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>حفظ للكادر</span>
                        </button>
                      </div>
                    </div>
                  ) : !isReadOnlyMode ? (
                    <select
                      value={slot1Id || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__add_new__') {
                          setAddStaffState({ periodIndex: def.index, slot: 1, name: '', role: 'nurse' });
                          return;
                        }
                        quickUpdatePeriodAssignment(currentShift.id, def.index, {
                          slot1StaffId: val || null,
                          reason: 'اختيار من قائمة الكادر',
                        });
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-hidden cursor-pointer"
                    >
                      <option value="">-- شاغر (بدون مناوب) --</option>
                      {activeStaff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({isNursingRole(s.role) ? 'تمريض' : 'تخدير'})
                        </option>
                      ))}
                      <option value="__add_new__">+ إضافة موظف جديد لقائمة الكادر...</option>
                    </select>
                  ) : slot1Staff ? (
                    <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          isNursingRole(slot1Staff.role) ? 'bg-sky-500' : 'bg-indigo-500'
                        }`}
                      />
                      <span>{slot1Staff.name}</span>
                    </div>
                  ) : (
                    <div className="text-slate-400 text-xs font-bold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>شاغر</span>
                    </div>
                  )}
                </div>

                {/* Flexible Slot 2 Dropdown Box (Registered Staff Roster) */}
                <div className="flex-1 bg-slate-50 rounded-xl p-3 border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold text-slate-500">المناوب الثاني:</span>
                    <div className="flex items-center gap-1.5">
                      {slot2Staff && (
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-md ${
                            isNursingRole(slot2Staff.role)
                              ? 'text-sky-700 bg-sky-100'
                              : 'text-indigo-700 bg-indigo-100'
                          }`}
                        >
                          {isNursingRole(slot2Staff.role) ? 'تمريض' : 'تخدير'}
                        </span>
                      )}
                      {!isReadOnlyMode && (
                        <button
                          type="button"
                          onClick={() =>
                            setAddStaffState(
                              isAddingSlot2
                                ? null
                                : { periodIndex: def.index, slot: 2, name: '', role: 'anesthetist' }
                            )
                          }
                          className="text-[10px] font-bold text-indigo-700 hover:text-indigo-950 flex items-center gap-0.5 cursor-pointer"
                          title="إضافة موظف جديد لقائمة الكادر وإسناده هنا"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>{isAddingSlot2 ? 'إلغاء' : '+ إضافة موظف'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isAddingSlot2 && !isReadOnlyMode ? (
                    <div className="space-y-1.5 bg-white p-2 rounded-lg border border-indigo-200">
                      <input
                        type="text"
                        value={addStaffState.name}
                        onChange={(e) =>
                          setAddStaffState((prev) => (prev ? { ...prev, name: e.target.value } : null))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddAndAssign();
                          }
                        }}
                        placeholder="اسم الموظف الجديد..."
                        className="w-full bg-slate-50 border border-indigo-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
                      />
                      <div className="flex items-center gap-1.5">
                        <select
                          value={addStaffState.role}
                          onChange={(e) =>
                            setAddStaffState((prev) =>
                              prev ? { ...prev, role: e.target.value as Role } : null
                            )
                          }
                          className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800"
                        >
                          <option value="nurse">تمريض</option>
                          <option value="anesthetist">تخدير</option>
                        </select>
                        <button
                          type="button"
                          onClick={handleAddAndAssign}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>حفظ للكادر</span>
                        </button>
                      </div>
                    </div>
                  ) : !isReadOnlyMode ? (
                    <select
                      value={slot2Id || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__add_new__') {
                          setAddStaffState({ periodIndex: def.index, slot: 2, name: '', role: 'anesthetist' });
                          return;
                        }
                        quickUpdatePeriodAssignment(currentShift.id, def.index, {
                          slot2StaffId: val || null,
                          reason: 'اختيار من قائمة الكادر',
                        });
                      }}
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:outline-hidden cursor-pointer"
                    >
                      <option value="">-- شاغر (بدون مناوب) --</option>
                      {activeStaff.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({isNursingRole(s.role) ? 'تمريض' : 'تخدير'})
                        </option>
                      ))}
                      <option value="__add_new__">+ إضافة موظف جديد لقائمة الكادر...</option>
                    </select>
                  ) : slot2Staff ? (
                    <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          isNursingRole(slot2Staff.role) ? 'bg-sky-500' : 'bg-indigo-500'
                        }`}
                      />
                      <span>{slot2Staff.name}</span>
                    </div>
                  ) : (
                    <div className="text-slate-400 text-xs font-bold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>شاغر</span>
                    </div>
                  )}
                </div>

                {/* Status & Manual Modal */}
                <div className="flex items-center gap-2 shrink-0 justify-end">
                  <span
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 ${
                      coverage.variant === 'double'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : coverage.variant === 'single'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-rose-50 text-rose-700 border border-rose-200'
                    }`}
                  >
                    {coverage.variant === 'vacant' ? (
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                    ) : (
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${
                          coverage.variant === 'double' ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      />
                    )}
                    <span>{coverage.comboLabel}</span>
                  </span>

                  {isSupervisorMode && !isReadOnlyMode && (
                    <button
                      onClick={() => onOpenManualOverride(def.index)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 transition flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3 text-slate-500" />
                      <span>تعديل مفصل</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Scheduled Medications for this Period (No confirmation states/icons) */}
              {(() => {
                const pDoses: Array<{
                  medName: string;
                  patientName?: string;
                  time: string;
                  staffTag: string | null;
                  hasMissingNursingStaff: boolean;
                }> = [];
                (currentShift.medications || []).forEach((m) => {
                  (m.scheduledDoses || []).forEach((d) => {
                    if (d.periodIndex === def.index) {
                      const resolved = resolveDoseStaffTag(currentShift, def.index, m.category, staffMap);
                      pDoses.push({
                        medName: m.name,
                        patientName: m.patientName,
                        time: formatTime12h(d.doseTime),
                        staffTag: resolved.staffTag,
                        hasMissingNursingStaff: resolved.hasMissingNursingStaff,
                      });
                    }
                  });
                });

                if (pDoses.length === 0) return null;

                return (
                  <div className="mt-3 p-3 rounded-xl bg-purple-50/80 border border-purple-200 text-xs text-purple-950 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-bold">
                      <Pill className="w-4 h-4 text-purple-600 shrink-0" />
                      <span className="text-purple-900">الجرعات المقررة في هذه الفترة ({pDoses.length}):</span>
                      <div className="flex flex-wrap gap-1.5">
                        {pDoses.map((item, idx) => (
                          <span
                            key={idx}
                            className={`px-2.5 py-1 rounded-lg font-bold text-xs flex items-center gap-1.5 ${
                              item.hasMissingNursingStaff
                                ? 'bg-amber-50 text-amber-900 border border-amber-300'
                                : 'bg-white text-purple-900 border border-purple-200 shadow-2xs'
                            }`}
                          >
                            <span>{item.medName}</span>
                            {item.patientName && (
                              <span className="text-slate-500 font-semibold">({item.patientName})</span>
                            )}
                            {item.staffTag ? (
                              <span className="text-sky-700 font-black">{item.staffTag}</span>
                            ) : (
                              <span className="text-amber-700 text-[10px]">(بدون كادر)</span>
                            )}
                            <span className="text-slate-600 font-bold">{item.time}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    <button
                      onClick={() => setActiveView('medications')}
                      className="text-purple-700 hover:text-purple-950 text-xs font-bold underline cursor-pointer"
                    >
                      فتح قسم العلاجات ←
                    </button>
                  </div>
                );
              })()}

              {/* Conflict Alert for consecutive hours if detected */}
              {hasConflict && assignment?.conflictReason && (
                <div className="mt-3 p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{assignment.conflictReason}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

