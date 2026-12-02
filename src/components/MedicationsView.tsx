import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { MedicationItem, MedicationCategory, MedicationFrequency, PatientRecord, ScheduledDose } from '../types';
import {
  getShiftPeriods,
  getPeriodStaffMembers,
  getPeriodNursingMembers,
  isNursingRole,
} from '../utils/fairnessEngine';
import { formatTime12h, toShiftOffsetMinutes } from '../utils/timeUtils';
import { TimePicker12h } from './TimePicker12h';
import {
  calculateMedicationDoses,
  getMedicationFrequencyLabel,
  FREQUENCY_CONFIG,
  groupMedicationsByPatient,
  formatPatientGroupedMedicationsText,
  formatPatientHeader,
  normalizePatientNameKey,
  resolveDoseStaffTag,
} from '../utils/medicationScheduler';
import {
  Pill,
  Clock,
  CheckCircle2,
  PlusCircle,
  Trash2,
  Edit2,
  Sparkles,
  Stethoscope,
  Syringe,
  Filter,
  Share2,
  X,
  Lock,
  Info,
  Copy,
  Users,
  AlertTriangle,
  User,
  UserPlus,
  FileText,
  Eye,
  EyeOff,
  Minimize2,
} from 'lucide-react';

export const MedicationsView: React.FC = () => {
  const {
    currentShift,
    database,
    updateShiftStartTime,
    addShiftPatient,
    updateShiftPatient,
    updatePatientHandoverNote,
    updateShiftQuickHandoverNote,
    deleteShiftPatient,
    addMedication,
    updateMedication,
    deleteMedication,
    loadSampleMedications,
    isSupervisorMode,
    isReadOnlyMode,
    setActiveView,
  } = useApp();

  // Tabs & Filters
  const [activeTab, setActiveTab] = useState<'patients' | 'periods' | 'medications'>('patients');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'nursing' | 'anesthesia'>('all');

  // Top Patient Registry inline states
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientAge, setNewPatientAge] = useState('');
  const [newPatientWeight, setNewPatientWeight] = useState('');
  const [newPatientBed, setNewPatientBed] = useState('');
  const [editingPatientId, setEditingPatientId] = useState<string | null>(null);
  const [editPatName, setEditPatName] = useState('');
  const [editPatAge, setEditPatAge] = useState('');
  const [editPatWeight, setEditPatWeight] = useState('');
  const [editPatBed, setEditPatBed] = useState('');
  const [editPatHandover, setEditPatHandover] = useState('');
  const [patientToDelete, setPatientToDelete] = useState<PatientRecord | null>(null);

  // Quick Handover Note states (per-patient synced + general shift note)
  const [handoverTargetId, setHandoverTargetId] = useState<string>('__general__');
  const [handoverDraftText, setHandoverDraftText] = useState('');

  // WhatsApp Export Flexibility Options
  const [waIncludeMeta, setWaIncludeMeta] = useState(true);
  const [waUltraCompact, setWaUltraCompact] = useState(false);
  const [waIncludeHandover, setWaIncludeHandover] = useState(false);

  // Medication Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medToDelete, setMedToDelete] = useState<MedicationItem | null>(null);

  // Medication Form states (default category: nursing)
  const [name, setName] = useState('');
  const [category, setCategory] = useState<MedicationCategory>('nursing');
  const [initialTime, setInitialTime] = useState('2:00م');
  const [frequency, setFrequency] = useState<MedicationFrequency>('once');
  const [selectedPatientValue, setSelectedPatientValue] = useState(''); // patient.id OR `legacy:<name>`
  const [isQuickAddPatientOpen, setIsQuickAddPatientOpen] = useState(false);
  const [quickPatientName, setQuickPatientName] = useState('');
  const [quickPatientAge, setQuickPatientAge] = useState('');
  const [quickPatientWeight, setQuickPatientWeight] = useState('');
  const [patientSelectError, setPatientSelectError] = useState<string | null>(null);
  const [bedNumber, setBedNumber] = useState('');
  const [dosage, setDosage] = useState('');
  const [route, setRoute] = useState('وريدي (IV)');
  const [notes, setNotes] = useState('');

  // Feedback banner
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const staffMap = useMemo(() => new Map(database.staff.map((s) => [s.id, s])), [database.staff]);
  const shiftPeriods = useMemo(() => getShiftPeriods(currentShift), [currentShift]);
  const shiftStart12h = useMemo(
    () => formatTime12h(shiftPeriods[0]?.startTime || currentShift?.startTime || '2:00م'),
    [shiftPeriods, currentShift?.startTime]
  );
  const shiftEnd12h = useMemo(
    () =>
      formatTime12h(
        shiftPeriods[shiftPeriods.length - 1]?.endTime || currentShift?.endTime || '8:00ص'
      ),
    [shiftPeriods, currentShift?.endTime]
  );
  const activeModeLabel = useMemo(() => {
    const mode =
      currentShift?.scheduleMode ||
      (shiftStart12h === '8:00ص' && shiftEnd12h === '2:00م'
        ? 'friday_6h'
        : shiftStart12h === '2:00م' && shiftEnd12h === '8:00ص'
        ? 'regular_18h'
        : 'custom_emergency');
    return mode === 'regular_18h'
      ? 'النظام الاعتيادي (18 ساعة)'
      : mode === 'friday_6h'
      ? 'نظام يوم الجمعة (6 ساعات)'
      : 'نظام مخصص / طارئ';
  }, [currentShift?.scheduleMode, shiftStart12h, shiftEnd12h]);
  const medications = currentShift?.medications || [];
  const shiftPatients = currentShift?.patients || [];

  // Combine registered shift patients + any legacy medication-only names for dropdown compatibility
  const selectablePatientOptions = useMemo(() => {
    const registeredNames = new Set(
      shiftPatients.map((p) => normalizePatientNameKey(p.name)).filter(Boolean)
    );
    const legacyNames: string[] = [];
    medications.forEach((m) => {
      const norm = normalizePatientNameKey(m.patientName);
      if (norm && !registeredNames.has(norm) && !legacyNames.includes(norm)) {
        legacyNames.push(norm);
      }
    });
    return { registered: shiftPatients, legacyNames };
  }, [shiftPatients, medications]);

  const patientById = useMemo(
    () => new Map(shiftPatients.map((p) => [p.id, p])),
    [shiftPatients]
  );

  // Live preview doses + dynamic nurse resolution inside modal
  const livePreviewDoses = useMemo(() => {
    if (!initialTime || !frequency) return [];
    return calculateMedicationDoses(initialTime, frequency, 'temp-preview', shiftPeriods);
  }, [initialTime, frequency, shiftPeriods]);

  const filteredMedications = useMemo(() => {
    return medications.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      return true;
    });
  }, [medications, categoryFilter]);

  const patientGroups = useMemo(() => {
    if (!currentShift) return [];
    return groupMedicationsByPatient(currentShift, filteredMedications, staffMap);
  }, [currentShift, filteredMedications, staffMap]);

  // Aggregate metrics (zero confirmation statuses)
  const stats = useMemo(() => {
    let totalDoses = 0;
    let missingNursingCount = 0;

    medications.forEach((m) => {
      (m.scheduledDoses || []).forEach((d) => {
        totalDoses++;
        if (currentShift) {
          const resolved = resolveDoseStaffTag(currentShift, d.periodIndex, m.category, staffMap);
          if (resolved.hasMissingNursingStaff) missingNursingCount++;
        }
      });
    });

    const uniquePatientsCount = new Set([
      ...shiftPatients.map((p) => normalizePatientNameKey(p.name)).filter(Boolean),
      ...medications.map((m) => normalizePatientNameKey(m.patientName)).filter(Boolean),
    ]).size;

    return {
      totalMedications: medications.length,
      totalPatients: uniquePatientsCount,
      totalDoses,
      missingNursingCount,
    };
  }, [medications, shiftPatients, currentShift, staffMap]);

  // Top Patient Registry Handlers
  const handleAddRegistryPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift || !newPatientName.trim()) return;
    const added = await addShiftPatient(currentShift.id, {
      name: newPatientName.trim(),
      age: newPatientAge.trim() || undefined,
      weight: newPatientWeight.trim() || undefined,
      bedNumber: newPatientBed.trim() || undefined,
    });
    if (added) {
      setNewPatientName('');
      setNewPatientAge('');
      setNewPatientWeight('');
      setNewPatientBed('');
      setActionNotice(`تم تسجيل المريض "${added.name}" في قائمة الخفارة بنجاح.`);
      setTimeout(() => setActionNotice(null), 4000);
    }
  };

  const handleStartEditPatient = (p: PatientRecord) => {
    setEditingPatientId(p.id);
    setEditPatName(p.name);
    setEditPatAge(p.age || '');
    setEditPatWeight(p.weight || '');
    setEditPatBed(p.bedNumber || '');
    setEditPatHandover(p.handoverNote || '');
  };

  const handleSaveEditPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift || !editingPatientId || !editPatName.trim()) return;
    await updateShiftPatient(currentShift.id, editingPatientId, {
      name: editPatName.trim(),
      age: editPatAge.trim(),
      weight: editPatWeight.trim(),
      bedNumber: editPatBed.trim(),
      handoverNote: editPatHandover.trim(),
    });
    setEditingPatientId(null);
    setActionNotice('تم تحديث بيانات المريض وملاحظته ومزامنة قائمة العلاجات.');
    setTimeout(() => setActionNotice(null), 4000);
  };

  const handleChangeHandoverTarget = (targetId: string) => {
    setHandoverTargetId(targetId);
    if (targetId === '__general__') {
      setHandoverDraftText(currentShift?.quickHandoverNote || '');
    } else {
      const pat = patientById.get(targetId);
      setHandoverDraftText(pat?.handoverNote || '');
    }
  };

  const handleSaveHandoverNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift) return;
    if (handoverTargetId === '__general__') {
      await updateShiftQuickHandoverNote(currentShift.id, handoverDraftText);
      setActionNotice('تم حفظ الملاحظة العامة السريعة للتسليم والاستلام.');
    } else {
      const targetPat = patientById.get(handoverTargetId);
      await updatePatientHandoverNote(currentShift.id, handoverTargetId, handoverDraftText);
      setActionNotice(
        `تمت مزامنة ملاحظة التسليم والاستلام للمريض "${targetPat?.name || ''}".`
      );
    }
    setTimeout(() => setActionNotice(null), 4000);
  };

  const handleShiftStartChange = async (newStart: string) => {
    if (!currentShift) return;
    const start12 = formatTime12h(newStart);
    await updateShiftStartTime(currentShift.id, start12);
    setActionNotice(`تم ضبط نقطة بداية الخفارة على ${start12} ومزامنة الفترات والعلاجات.`);
    setTimeout(() => setActionNotice(null), 4000);
  };

  const handleDeletePatientConfirm = async () => {
    if (!currentShift || !patientToDelete) return;
    await deleteShiftPatient(currentShift.id, patientToDelete.id);
    setPatientToDelete(null);
    setActionNotice('تمت إزالة المريض من قائمة التسجيل.');
    setTimeout(() => setActionNotice(null), 4000);
  };

  const handleOpenAdd = (preselectedPatientId?: string) => {
    setEditingMedId(null);
    setName('');
    setCategory('nursing');
    setInitialTime(shiftStart12h);
    setFrequency('once');
    setPatientSelectError(null);
    setQuickPatientName('');
    setQuickPatientAge('');
    setQuickPatientWeight('');

    if (preselectedPatientId) {
      const targetP = patientById.get(preselectedPatientId);
      setSelectedPatientValue(preselectedPatientId);
      setBedNumber(targetP?.bedNumber || '');
      setIsQuickAddPatientOpen(false);
    } else if (shiftPatients.length === 1) {
      setSelectedPatientValue(shiftPatients[0].id);
      setBedNumber(shiftPatients[0].bedNumber || '');
      setIsQuickAddPatientOpen(false);
    } else {
      setSelectedPatientValue('');
      setBedNumber('');
      setIsQuickAddPatientOpen(
        selectablePatientOptions.registered.length === 0 &&
          selectablePatientOptions.legacyNames.length === 0
      );
    }

    setDosage('');
    setRoute('وريدي (IV)');
    setNotes('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (med: MedicationItem) => {
    setEditingMedId(med.id);
    setName(med.name);
    setCategory(med.category);
    setInitialTime(formatTime12h(med.initialTime));
    setFrequency(med.frequency);
    setPatientSelectError(null);
    setQuickPatientName('');
    setQuickPatientAge('');
    setQuickPatientWeight('');
    setIsQuickAddPatientOpen(false);

    const matchedRegistered =
      (med.patientId && patientById.get(med.patientId)) ||
      shiftPatients.find(
        (p) => normalizePatientNameKey(p.name) === normalizePatientNameKey(med.patientName)
      );

    if (matchedRegistered) {
      setSelectedPatientValue(matchedRegistered.id);
    } else if (med.patientName?.trim()) {
      setSelectedPatientValue(`legacy:${normalizePatientNameKey(med.patientName)}`);
    } else {
      setSelectedPatientValue('');
    }

    setBedNumber(med.bedNumber || matchedRegistered?.bedNumber || '');
    setDosage(med.dosage || '');
    setRoute(med.route || 'وريدي (IV)');
    setNotes(med.notes || '');
    setIsModalOpen(true);
  };

  const handleQuickAddPatientInModal = async () => {
    if (!currentShift || !quickPatientName.trim()) {
      setPatientSelectError('يرجى إدخال اسم المريض أولاً.');
      return;
    }
    const created = await addShiftPatient(currentShift.id, {
      name: quickPatientName.trim(),
      age: quickPatientAge.trim() || undefined,
      weight: quickPatientWeight.trim() || undefined,
    });
    if (created) {
      setSelectedPatientValue(created.id);
      if (created.bedNumber && !bedNumber) {
        setBedNumber(created.bedNumber);
      }
      setIsQuickAddPatientOpen(false);
      setQuickPatientName('');
      setQuickPatientAge('');
      setQuickPatientWeight('');
      setPatientSelectError(null);
    }
  };

  const handleSaveMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentShift || !name.trim()) return;

    let resolvedPatientId: string | undefined;
    let resolvedPatientName: string | undefined;
    let resolvedBed = bedNumber.trim() || undefined;

    if (isQuickAddPatientOpen && quickPatientName.trim()) {
      const created = await addShiftPatient(currentShift.id, {
        name: quickPatientName.trim(),
        age: quickPatientAge.trim() || undefined,
        weight: quickPatientWeight.trim() || undefined,
      });
      if (created) {
        resolvedPatientId = created.id;
        resolvedPatientName = created.name;
        if (!resolvedBed && created.bedNumber) resolvedBed = created.bedNumber;
      }
    } else if (selectedPatientValue.startsWith('legacy:')) {
      resolvedPatientName = selectedPatientValue.slice('legacy:'.length);
    } else if (selectedPatientValue) {
      const reg = patientById.get(selectedPatientValue);
      if (reg) {
        resolvedPatientId = reg.id;
        resolvedPatientName = reg.name;
        if (!resolvedBed && reg.bedNumber) resolvedBed = reg.bedNumber;
      }
    }

    if (!resolvedPatientName) {
      setPatientSelectError('يرجى اختيار المريض من القائمة أو إضافة مريض جديد.');
      return;
    }

    const intervalHours = FREQUENCY_CONFIG[frequency]?.intervalHours || 24;

    if (editingMedId) {
      await updateMedication(currentShift.id, editingMedId, {
        name: name.trim(),
        category,
        initialTime,
        frequency,
        intervalHours,
        patientId: resolvedPatientId,
        patientName: resolvedPatientName,
        bedNumber: resolvedBed,
        dosage: dosage.trim() || undefined,
        route: route.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setActionNotice(`تم تحديث العلاج "${name}" ومزامنة جرعاته تلقائياً.`);
    } else {
      await addMedication(currentShift.id, {
        name: name.trim(),
        category,
        initialTime,
        frequency,
        intervalHours,
        patientId: resolvedPatientId,
        patientName: resolvedPatientName,
        bedNumber: resolvedBed,
        dosage: dosage.trim() || undefined,
        route: route.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setActionNotice(`تمت إضافة العلاج "${name}" للمريض ${resolvedPatientName} بنجاح.`);
    }

    setIsModalOpen(false);
    setTimeout(() => setActionNotice(null), 5000);
  };

  const handleDeleteConfirm = async () => {
    if (!currentShift || !medToDelete) return;
    await deleteMedication(currentShift.id, medToDelete.id);
    setMedToDelete(null);
    setActionNotice('تم حذف العلاج بنجاح.');
    setTimeout(() => setActionNotice(null), 4000);
  };

  // Strict clean WhatsApp format grouped by patient with flexibility toggles (meta, ultra-compact, handover note)
  const buildMedicationsWhatsAppText = (): string => {
    if (!currentShift) return '';
    return formatPatientGroupedMedicationsText(currentShift, staffMap, filteredMedications, {
      includePatientMeta: waIncludeMeta,
      ultraCompact: waUltraCompact,
      includeHandoverNotes: waIncludeHandover,
    });
  };

  const handleCopyMedicationsText = async () => {
    const text = buildMedicationsWhatsAppText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setActionNotice('تم نسخ جدول العلاجات المجمع حسب المريض بنظام 12 ساعة إلى الحافظة.');
    } catch {
      setActionNotice('تعذر النسخ التلقائي — يمكنك استخدام زر الإرسال للواتساب.');
    }
    setTimeout(() => setActionNotice(null), 4500);
  };

  const handleShareMedicationsWhatsApp = async () => {
    const text = buildMedicationsWhatsAppText();
    if (!text) return;
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    try {
      const link = document.createElement('a');
      link.href = waUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // ignore
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore
    }
    setActionNotice('تم فتح مشاركة جدول العلاجات النظيف عبر واتساب.');
    setTimeout(() => setActionNotice(null), 4500);
  };

  if (!currentShift) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-500 font-bold">يرجى اختيار خفارة من شريط التواريخ بالأعلى</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5 flex-wrap">
              <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                <Pill className="w-4 h-4" />
              </div>
              <h2 className="text-lg font-black text-slate-900">
                جدول العلاجات والجرعات الدوائية — الخفارة رقم {currentShift.number}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-800 text-xs font-bold border border-purple-200">
                متزامن مع {shiftPeriods.length} فترات (12س ص/م)
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium">
              يتولى التمريض مسؤولية العلاجات افتراضياً مع سحب أسماء الممرضين تلقائياً من جدول الفترات وتصدير نظيف حسب المريض.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {medications.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setWaUltraCompact((v) => !v)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs border transition cursor-pointer ${
                    waUltraCompact
                      ? 'bg-purple-100 text-purple-900 border-purple-300 shadow-2xs'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                  }`}
                  title="تبديل صيغة الواتساب بين الوضع العادي ووضع مختصر جداً المدمج"
                >
                  <Minimize2 className="w-3.5 h-3.5 text-purple-600" />
                  <span>{waUltraCompact ? 'الوضع: مختصر جداً' : 'الوضع: عادي'}</span>
                </button>
                <button
                  onClick={handleCopyMedicationsText}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-slate-600" />
                  <span>نسخ العلاجات</span>
                </button>
                <button
                  onClick={handleShareMedicationsWhatsApp}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>إرسال للواتساب</span>
                </button>
              </>
            )}

            {!isReadOnlyMode ? (
              <>
                <button
                  onClick={() => handleOpenAdd()}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white font-bold text-xs shadow-sm transition cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>+ إضافة علاج جديد</span>
                </button>

                {medications.length === 0 && (
                  <button
                    onClick={() => loadSampleMedications(currentShift.id)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-300 font-bold text-xs transition cursor-pointer"
                    title="تحميل عينة مرضى وعلاجات نموذجية"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                    <span>تحميل علاجات نموذجية (RCU)</span>
                  </button>
                )}
              </>
            ) : (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-300 font-bold text-xs">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                <span>وضع العرض فقط (التعديل محجوب)</span>
              </span>
            )}
          </div>
        </div>

        {actionNotice && (
          <div className="mt-3 p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 font-bold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>{actionNotice}</span>
            </span>
            <button onClick={() => setActionNotice(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Shift Start Time & Active Schedule Mode Strip */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-700 font-bold">
            <Clock className="w-4 h-4 text-sky-600 shrink-0" />
            <span>نطاق الخفارة النشط (12س ص/م):</span>
            <span className="px-2 py-0.5 rounded-lg bg-sky-50 text-sky-900 border border-sky-200 font-black">
              من {shiftStart12h} إلى {shiftEnd12h}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-purple-50 text-purple-900 border border-purple-200 font-bold text-[11px]">
              {activeModeLabel}
            </span>
          </div>

          {!isReadOnlyMode && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleShiftStartChange('2:00م')}
                className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer ${
                  shiftStart12h === '2:00م'
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                2:00م (اعتيادي)
              </button>
              <button
                type="button"
                onClick={() => handleShiftStartChange('8:00ص')}
                className={`px-2.5 py-1 rounded-lg font-bold border transition cursor-pointer ${
                  shiftStart12h === '8:00ص'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
                }`}
              >
                8:00ص (طارئ/جمعة)
              </button>
              <TimePicker12h
                compact
                value={shiftStart12h}
                onChange={(val) => handleShiftStartChange(val)}
              />
            </div>
          )}
        </div>

        {/* Stats Row (Zero Confirmation Statuses) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3 pt-3 border-t border-slate-100 text-xs">
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="text-slate-400 font-bold text-[11px] mb-0.5">عدد المرضى</div>
            <div className="text-lg font-black text-slate-900">{stats.totalPatients}</div>
          </div>
          <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="text-slate-400 font-bold text-[11px] mb-0.5">إجمالي العلاجات</div>
            <div className="text-lg font-black text-slate-900">{stats.totalMedications}</div>
          </div>
          <div className="bg-purple-50 p-3 rounded-xl border border-purple-200">
            <div className="text-purple-700 font-bold text-[11px] mb-0.5">إجمالي الجرعات المجدولة</div>
            <div className="text-lg font-black text-purple-900">{stats.totalDoses}</div>
          </div>
          <div
            className={`p-3 rounded-xl border ${
              stats.missingNursingCount > 0
                ? 'bg-amber-50 border-amber-300'
                : 'bg-emerald-50 border-emerald-200'
            }`}
          >
            <div
              className={`font-bold text-[11px] mb-0.5 ${
                stats.missingNursingCount > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              تغطية الكادر للجرعات
            </div>
            <div
              className={`text-sm font-black ${
                stats.missingNursingCount > 0 ? 'text-amber-900' : 'text-emerald-800'
              }`}
            >
              {stats.missingNursingCount > 0
                ? `${stats.missingNursingCount} جرعة بدون ممرض`
                : 'مكتملة الربط بالكادر'}
            </div>
          </div>
        </div>
      </div>

      {/* TOP SECTION: PRE-REGISTER PATIENTS FOR THE SHIFT */}
      <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                قائمة المرضى في الخفارة ({shiftPatients.length})
              </h3>
              <p className="text-[11px] text-slate-500 font-medium">
                أدخل اسم المريض أولاً (مع العمر والوزن اختيارياً)، ثم اختر المريض من القائمة المنسدلة عند إضافة أي علاج.
              </p>
            </div>
          </div>
        </div>

        {!isReadOnlyMode && (
          <form
            onSubmit={handleAddRegistryPatient}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200"
          >
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                اسم المريض <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newPatientName}
                onChange={(e) => setNewPatientName(e.target.value)}
                placeholder="مثال: قاسم"
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                العمر (اختياري)
              </label>
              <input
                type="text"
                value={newPatientAge}
                onChange={(e) => setNewPatientAge(e.target.value)}
                placeholder="مثال: 5 سنوات"
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                الوزن (اختياري)
              </label>
              <input
                type="text"
                value={newPatientWeight}
                onChange={(e) => setNewPatientWeight(e.target.value)}
                placeholder="مثال: 18 كغم"
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
              />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                السرير
              </label>
              <input
                type="text"
                value={newPatientBed}
                onChange={(e) => setNewPatientBed(e.target.value)}
                placeholder="RCU-1"
                className="w-full bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-xs text-slate-800 focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
              />
            </div>
            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                className="w-full py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>إضافة المريض</span>
              </button>
            </div>
          </form>
        )}

        {/* Registered Shift Patients List */}
        {shiftPatients.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {shiftPatients.map((patient) => {
              const medCount = medications.filter(
                (m) =>
                  m.patientId === patient.id ||
                  normalizePatientNameKey(m.patientName) === normalizePatientNameKey(patient.name)
              ).length;
              const isEditingThis = editingPatientId === patient.id;

              if (isEditingThis) {
                return (
                  <form
                    key={patient.id}
                    onSubmit={handleSaveEditPatient}
                    className="p-3 rounded-xl bg-sky-50 border border-sky-300 space-y-2 text-xs"
                  >
                    <input
                      type="text"
                      required
                      value={editPatName}
                      onChange={(e) => setEditPatName(e.target.value)}
                      placeholder="اسم المريض *"
                      className="w-full bg-white border border-sky-300 rounded-lg px-2.5 py-1.5 font-bold text-slate-900"
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="text"
                        value={editPatAge}
                        onChange={(e) => setEditPatAge(e.target.value)}
                        placeholder="العمر (اختياري)"
                        className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px]"
                      />
                      <input
                        type="text"
                        value={editPatWeight}
                        onChange={(e) => setEditPatWeight(e.target.value)}
                        placeholder="الوزن (اختياري)"
                        className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px]"
                      />
                      <input
                        type="text"
                        value={editPatBed}
                        onChange={(e) => setEditPatBed(e.target.value)}
                        placeholder="السرير"
                        className="bg-white border border-slate-300 rounded-lg px-2 py-1 text-[11px]"
                      />
                    </div>
                    <input
                      type="text"
                      value={editPatHandover}
                      onChange={(e) => setEditPatHandover(e.target.value)}
                      placeholder="ملاحظة تسليم واستلام للمريض (اختياري)"
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-[11px]"
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingPatientId(null)}
                        className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 font-bold text-[11px] cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg bg-sky-600 text-white font-bold text-[11px] cursor-pointer"
                      >
                        حفظ
                      </button>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={patient.id}
                  className="p-3 rounded-xl bg-slate-50/80 border border-slate-200 flex items-center justify-between gap-2 hover:border-sky-300 transition"
                >
                  <div className="min-w-0">
                    <div className="font-black text-slate-900 text-xs truncate">
                      {formatPatientHeader(patient.name, patient.age, patient.weight)}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                      {patient.bedNumber && (
                        <span className="font-semibold text-slate-600">{patient.bedNumber}</span>
                      )}
                      <span className="text-purple-700 font-bold">{medCount} علاجات</span>
                    </div>
                    {patient.handoverNote && (
                      <div className="text-[11px] text-teal-800 bg-teal-50 border border-teal-200 rounded-md px-2 py-0.5 mt-1 truncate">
                        تسليم: {patient.handoverNote}
                      </div>
                    )}
                  </div>

                  {!isReadOnlyMode && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenAdd(patient.id)}
                        className="px-2 py-1 rounded-lg bg-purple-100 hover:bg-purple-200 text-purple-900 font-bold text-[11px] cursor-pointer"
                        title="إضافة علاج لهذا المريض"
                      >
                        + علاج
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartEditPatient(patient)}
                        className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg cursor-pointer"
                        title="تعديل بيانات المريض"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPatientToDelete(patient)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="حذف المريض"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="text-center py-3 text-xs text-slate-400 font-medium bg-slate-50 rounded-xl border border-dashed border-slate-200">
            لم يتم تسجيل مرضى في هذه الخفارة بعد — أضف اسم المريض أعلاه (العمر والوزن اختياريان).
          </div>
        )}
      </div>

      {/* QUICK HANDOVER NOTE SECTION (SYNCED PER PATIENT + GENERAL SHIFT NOTE) */}
      <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                ملخص سريع للتسليم والاستلام (Handover Note)
              </h3>
              <p className="text-[11px] text-slate-500 font-medium">
                ملاحظات سريعة غير دوائية (مثل متابعة تنفسية أو تحضير فحص) تتم مزامنتها مع كل مريض وإلحاقها اختيارياً برسالة الواتساب.
              </p>
            </div>
          </div>
        </div>

        {!isReadOnlyMode && (
          <form
            onSubmit={handleSaveHandoverNote}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-slate-50 p-3.5 rounded-xl border border-slate-200"
          >
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                تخصيص الملاحظة لـ:
              </label>
              <select
                value={handoverTargetId}
                onChange={(e) => handleChangeHandoverTarget(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-teal-500 focus:outline-hidden cursor-pointer"
              >
                <option value="__general__">ملاحظة عامة للخفارة</option>
                {shiftPatients.map((p) => (
                  <option key={p.id} value={p.id}>
                    المريض: {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-6">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                نص الملاحظة السريعة:
              </label>
              <input
                type="text"
                value={handoverDraftText}
                onChange={(e) => setHandoverDraftText(e.target.value)}
                placeholder="مثال: متابعة الأوكسجين وتحضير فحص الدم صباحاً..."
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-teal-500 focus:outline-hidden"
              />
            </div>

            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                className="w-full py-2 px-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-2xs cursor-pointer transition"
              >
                حفظ الملاحظة
              </button>
            </div>
          </form>
        )}

        {/* Synced Active Handover Notes Chips */}
        {(shiftPatients.some((p) => p.handoverNote?.trim()) || currentShift.quickHandoverNote?.trim()) && (
          <div className="flex flex-wrap gap-2 text-xs">
            {shiftPatients
              .filter((p) => p.handoverNote?.trim())
              .map((p) => (
                <div
                  key={p.id}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-950"
                >
                  <span className="font-black">{p.name}:</span>
                  <span>{p.handoverNote}</span>
                  {!isReadOnlyMode && (
                    <button
                      type="button"
                      onClick={() => updatePatientHandoverNote(currentShift.id, p.id, '')}
                      className="text-teal-600 hover:text-rose-600 cursor-pointer"
                      title="مسح الملاحظة"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            {currentShift.quickHandoverNote?.trim() && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-800">
                <span className="font-black">عام:</span>
                <span>{currentShift.quickHandoverNote}</span>
                {!isReadOnlyMode && (
                  <button
                    type="button"
                    onClick={() => updateShiftQuickHandoverNote(currentShift.id, '')}
                    className="text-slate-500 hover:text-rose-600 cursor-pointer"
                    title="مسح الملاحظة"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rules Notice */}
      <div className="bg-purple-50/70 border border-purple-200 rounded-2xl p-4 text-xs text-purple-950 font-medium flex items-start gap-3">
        <Info className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold">قواعد ربط العلاجات بجدول المناوبات والتصدير:</p>
          <ul className="list-disc list-inside space-y-0.5 text-purple-900 text-[11px]">
            <li>يُختار المريض من القائمة المنسدلة للخفارة دون تكرار اسمه في كل سطر علاج، مع إظهار العمر أو الوزن تلقائياً فقط عند إدخالهما.</li>
            <li>يتولى كادر التمريض مسؤولية إعطاء العلاجات افتراضياً، ويُستخرج اسم الممرض (أو الممرضَين معاً مثل حوراء+محمد) تلقائياً من جدول الفترات.</li>
            <li>رسائل النسخ والمشاركة للواتساب منظمة باسم المريض أولاً وتوقيت 12 ساعة (ص/م) بشكل نصي نظيف بدون إيموجيات أو حالات تأكيد.</li>
          </ul>
        </div>
      </div>

      {/* Tabs & Category Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            onClick={() => setActiveTab('patients')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'patients'
                ? 'bg-white text-purple-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-purple-600" />
            <span>حسب المريض ({patientGroups.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('periods')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'periods'
                ? 'bg-white text-purple-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-purple-600" />
            <span>عرض الفترات المتزامنة ({shiftPeriods.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('medications')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'medications'
                ? 'bg-white text-purple-900 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Pill className="w-3.5 h-3.5 text-purple-600" />
            <span>قائمة العلاجات الشاملة ({filteredMedications.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
            <Filter className="w-3 h-3 text-slate-400" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as any)}
              className="bg-transparent font-bold text-slate-700 outline-hidden cursor-pointer"
            >
              <option value="all">كافة التصنيفات</option>
              <option value="nursing">تمريض</option>
              <option value="anesthesia">تخدير</option>
            </select>
          </div>
        </div>
      </div>

      {/* TAB 1: PATIENT-GROUPED PRIMARY VIEW */}
      {activeTab === 'patients' && (
        <div className="space-y-4">
          {patientGroups.length > 0 ? (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {patientGroups.map((group) => (
                  <div
                    key={group.patientKey}
                    className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
                  >
                    <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="font-black text-slate-900 text-sm">{group.patientHeader}</h3>
                          <div className="flex flex-wrap items-center gap-2">
                            {group.bedNumber && (
                              <span className="text-[11px] font-semibold text-slate-500">
                                {group.bedNumber}
                              </span>
                            )}
                            {group.handoverNote && (
                              <span className="text-[11px] font-bold text-teal-800 bg-teal-50 border border-teal-200 rounded-md px-2 py-0.5">
                                تسليم: {group.handoverNote}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-900 text-xs font-bold">
                        {group.doses.length} جرعات
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {group.doses.map((entry) => (
                        <div
                          key={entry.dose.id}
                          className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            entry.hasMissingNursingStaff ? 'bg-amber-50/60' : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-black text-slate-900 text-sm">
                                {entry.medication.name}
                              </span>
                              {entry.staffTag ? (
                                <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 font-bold text-xs">
                                  {entry.staffTag}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[11px]">
                                  <AlertTriangle className="w-3 h-3 text-amber-700" />
                                  <span>
                                    {entry.medication.category === 'nursing'
                                      ? 'لا يوجد كادر تمريضي مناوب في هذه الفترة'
                                      : 'لا يوجد كادر تخدير مناوب في هذه الفترة'}
                                  </span>
                                </span>
                              )}
                              <span className="font-black text-purple-800">{entry.time12h}</span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                              <span>الفترة {entry.dose.periodIndex + 1}</span>
                              {entry.medication.dosage && <span>({entry.medication.dosage})</span>}
                              {entry.medication.route && <span>{entry.medication.route}</span>}
                              <span>{getMedicationFrequencyLabel(entry.medication.frequency)}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {entry.hasMissingNursingStaff && (
                              <button
                                type="button"
                                onClick={() => setActiveView('periods')}
                                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] cursor-pointer"
                              >
                                تعيين ممرض
                              </button>
                            )}
                            {!isReadOnlyMode && isSupervisorMode && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEdit(entry.medication)}
                                  className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg cursor-pointer"
                                  title="تعديل العلاج"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setMedToDelete(entry.medication)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                  title="حذف العلاج"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* Clean Text Preview Ready for WhatsApp with Flexibility Toggles */}
              <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 shadow-xs space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-700">
                  <span className="text-xs font-bold text-slate-200">
                    معاينة نص التصدير النظيف للواتساب (مجمع حسب المريض):
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* 1-click Show/Hide Age & Weight */}
                    <button
                      type="button"
                      onClick={() => setWaIncludeMeta((v) => !v)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                        waIncludeMeta
                          ? 'bg-sky-600/20 border-sky-400 text-sky-200'
                          : 'bg-slate-800 border-slate-600 text-slate-400'
                      }`}
                    >
                      {waIncludeMeta ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                      <span>{waIncludeMeta ? 'العمر والوزن: ظاهر' : 'العمر والوزن: مخفي'}</span>
                    </button>

                    {/* 1-click Ultra-Compact Mode */}
                    <button
                      type="button"
                      onClick={() => setWaUltraCompact((v) => !v)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                        waUltraCompact
                          ? 'bg-purple-600/30 border-purple-400 text-purple-200'
                          : 'bg-slate-800 border-slate-600 text-slate-300'
                      }`}
                    >
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span>{waUltraCompact ? 'الوضع: مختصر جداً' : 'الوضع: قياسي'}</span>
                    </button>

                    {/* Optional Toggle: Append Handover Note */}
                    <label className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border border-slate-600 bg-slate-800 text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={waIncludeHandover}
                        onChange={(e) => setWaIncludeHandover(e.target.checked)}
                        className="accent-teal-500 cursor-pointer"
                      />
                      <span>إلحاق ملخص التسليم</span>
                    </label>

                    <button
                      type="button"
                      onClick={handleCopyMedicationsText}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ النص</span>
                    </button>
                  </div>
                </div>
                <pre className="text-xs font-sans whitespace-pre-wrap leading-relaxed text-slate-100">
                  {buildMedicationsWhatsAppText()}
                </pre>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
              <Pill className="w-12 h-12 text-purple-300 mx-auto mb-3" />
              <h3 className="font-bold text-slate-800 text-sm mb-1">لا توجد علاجات مسجلة في هذه الخفارة</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
                أضف المرضى في القائمة أعلاه ثم اضغط على "+ إضافة علاج جديد" لاختيار المريض وجدولة الجرعات، أو حمّل العينة النموذجية.
              </p>
              {!isReadOnlyMode && (
                <div className="flex items-center justify-center gap-2">
                  <button
                    onClick={() => handleOpenAdd()}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
                  >
                    + إضافة علاج جديد
                  </button>
                  <button
                    onClick={() => loadSampleMedications(currentShift.id)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 cursor-pointer"
                  >
                    تحميل علاجات نموذجية (RCU)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DYNAMIC PERIODS SYNCHRONIZED VIEW */}
      {activeTab === 'periods' && (
        <div className="space-y-4">
          {shiftPeriods.map((pDef) => {
            const assignment = currentShift.assignments.find((a) => a.periodIndex === pDef.index);
            const { members } = getPeriodStaffMembers(assignment, staffMap);
            const periodNurses = getPeriodNursingMembers(assignment, staffMap);

            const periodDoses: Array<{ medication: MedicationItem; dose: ScheduledDose }> = [];
            filteredMedications.forEach((med) => {
              (med.scheduledDoses || []).forEach((dose) => {
                if (dose.periodIndex === pDef.index) {
                  periodDoses.push({ medication: med, dose });
                }
              });
            });

            const shiftStartStr = shiftPeriods[0]?.startTime || '2:00م';
            periodDoses.sort(
              (a, b) =>
                toShiftOffsetMinutes(a.dose.doseTime, shiftStartStr) -
                toShiftOffsetMinutes(b.dose.doseTime, shiftStartStr)
            );

            const hasDoses = periodDoses.length > 0;

            return (
              <div
                key={pDef.index}
                className={`bg-white rounded-2xl border transition-all shadow-xs ${
                  hasDoses ? 'border-purple-300' : 'border-slate-200'
                }`}
              >
                <div className="p-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/70 rounded-t-2xl">
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-lg bg-slate-800 text-white font-black text-xs flex items-center justify-center">
                      {pDef.index + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-slate-900 text-sm">{pDef.label}</h3>
                        <span className="text-xs text-slate-500 font-semibold flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>{pDef.displayTime}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* On-duty staff badges */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {members.length > 0 ? (
                      members.map((m) => (
                        <div
                          key={m.id}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border font-bold shadow-2xs ${
                            isNursingRole(m.role)
                              ? 'border-sky-200 text-sky-950'
                              : 'border-indigo-200 text-indigo-950'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isNursingRole(m.role) ? 'bg-sky-500' : 'bg-indigo-500'
                            }`}
                          />
                          <span>{m.name}</span>
                          <span className="text-[10px] text-slate-500">
                            ({isNursingRole(m.role) ? 'تمريض' : 'تخدير'})
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-bold">
                        فترة شاغرة
                      </span>
                    )}

                    {hasDoses && periodNurses.length === 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[11px]">
                        تنبيه: لا يوجد ممرض مناوب
                      </span>
                    )}

                    <span
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold ${
                        hasDoses ? 'bg-purple-100 text-purple-900' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {hasDoses ? `${periodDoses.length} جرعات` : 'لا توجد جرعات مجدولة'}
                    </span>
                  </div>
                </div>

                <div className="p-4">
                  {hasDoses ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {periodDoses.map(({ medication: med, dose }) => {
                        const resolved = resolveDoseStaffTag(
                          currentShift,
                          pDef.index,
                          med.category,
                          staffMap
                        );

                        return (
                          <div
                            key={dose.id}
                            className={`p-3.5 rounded-xl border transition-all ${
                              resolved.hasMissingNursingStaff
                                ? 'bg-amber-50/60 border-amber-300'
                                : 'bg-white border-slate-200 hover:border-purple-300'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 mb-2">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-slate-900 text-sm">{med.name}</span>
                                  {resolved.staffTag ? (
                                    <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 text-xs font-black">
                                      {resolved.staffTag}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                                      لا يوجد كادر مناوب
                                    </span>
                                  )}
                                </div>
                                {(med.patientName || med.bedNumber) && (
                                  <div className="text-xs text-slate-600 font-semibold mt-0.5">
                                    {med.patientName && <span>المريض: {med.patientName}</span>}
                                    {med.bedNumber && (
                                      <span className="text-slate-400"> ({med.bedNumber})</span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-xs text-slate-800 shrink-0">
                                {formatTime12h(dose.doseTime)}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                              {med.dosage && (
                                <span className="bg-slate-100 px-2 py-0.5 rounded-md font-semibold text-slate-700">
                                  الجرعة: {med.dosage}
                                </span>
                              )}
                              {med.route && (
                                <span className="bg-slate-100 px-2 py-0.5 rounded-md font-semibold text-slate-700">
                                  المسار: {med.route}
                                </span>
                              )}
                              <span className="text-[11px] text-slate-400">
                                {getMedicationFrequencyLabel(med.frequency)}
                              </span>
                            </div>

                            {med.notes && (
                              <p className="text-[11px] text-slate-500 mt-2 bg-slate-50 p-2 rounded-lg border border-slate-100">
                                {med.notes}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-4 text-center text-xs text-slate-400 font-medium">
                      لا توجد علاجات مجدولة خلال هذه الفترة ({pDef.displayTime}).
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: ALL MEDICATIONS MANAGEMENT LIST */}
      {activeTab === 'medications' && (
        <div className="space-y-4">
          {filteredMedications.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredMedications.map((med) => {
                const isNursing = med.category === 'nursing';

                return (
                  <div
                    key={med.id}
                    className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:border-purple-300 transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              isNursing ? 'bg-sky-100 text-sky-700' : 'bg-indigo-100 text-indigo-700'
                            }`}
                          >
                            {isNursing ? (
                              <Stethoscope className="w-5 h-5" />
                            ) : (
                              <Syringe className="w-5 h-5" />
                            )}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="font-bold text-slate-900 text-base">{med.name}</h3>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  isNursing
                                    ? 'bg-sky-100 text-sky-800 border border-sky-200'
                                    : 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                }`}
                              >
                                {isNursing ? 'تمريض' : 'تخدير'}
                              </span>
                            </div>
                            {(med.patientName || med.bedNumber) && (
                              <div className="text-xs text-slate-500 font-semibold mt-0.5">
                                {med.patientName && <span>المريض: {med.patientName}</span>}
                                {med.bedNumber && (
                                  <span className="text-slate-400"> ({med.bedNumber})</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {!isReadOnlyMode && isSupervisorMode && (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleOpenEdit(med)}
                              className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded-lg transition cursor-pointer"
                              title="تعديل العلاج وأوقات الجرعات"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setMedToDelete(med)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                              title="حذف هذا العلاج"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs mb-3">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                          وقت البدء: <strong>{formatTime12h(med.initialTime)}</strong>
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-800 font-semibold border border-purple-200">
                          {getMedicationFrequencyLabel(med.frequency)}
                        </span>
                        {med.dosage && (
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                            الجرعة: {med.dosage}
                          </span>
                        )}
                        {med.route && (
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                            المسار: {med.route}
                          </span>
                        )}
                      </div>

                      {med.notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100 mb-3">
                          {med.notes}
                        </p>
                      )}

                      <div>
                        <div className="text-[11px] font-bold text-slate-500 mb-1.5">
                          الجرعات المجدولة والكادر المناوب ({(med.scheduledDoses || []).length}):
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {(med.scheduledDoses || []).map((dose) => {
                            const pDef =
                              shiftPeriods.find((p) => p.index === dose.periodIndex) ||
                              shiftPeriods[dose.periodIndex];
                            const resolved = resolveDoseStaffTag(
                              currentShift,
                              dose.periodIndex,
                              med.category,
                              staffMap
                            );

                            return (
                              <div
                                key={dose.id}
                                className={`p-2.5 rounded-xl border text-right text-xs ${
                                  resolved.hasMissingNursingStaff
                                    ? 'bg-amber-50 border-amber-300 text-amber-950'
                                    : 'bg-slate-50 border-slate-200 text-slate-800'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 font-bold text-xs mb-0.5">
                                  <span>{formatTime12h(dose.doseTime)}</span>
                                  <span
                                    className={
                                      resolved.staffTag ? 'text-sky-700' : 'text-amber-700 text-[10px]'
                                    }
                                  >
                                    {resolved.staffTag || 'بدون كادر تمريضي'}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 truncate" title={pDef?.label}>
                                  الفترة {dose.periodIndex + 1} ({pDef?.displayTime || ''})
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-12 text-center border border-slate-200">
              <Pill className="w-12 h-12 text-purple-300 mx-auto mb-3" />
              <h3 className="font-bold text-slate-800 text-sm mb-1">لا توجد علاجات مسجلة في هذه الخفارة</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
                يمكنك الضغط على زر "+ إضافة علاج جديد" لإدخال العلاجات وجدولتها تلقائياً.
              </p>
              {!isReadOnlyMode && (
                <div className="flex items-center justify-center gap-2">
                  <button
                    onClick={() => handleOpenAdd()}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs cursor-pointer"
                  >
                    + إضافة علاج جديد
                  </button>
                  <button
                    onClick={() => loadSampleMedications(currentShift.id)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl border border-slate-300 cursor-pointer"
                  >
                    تحميل علاجات نموذجية (RCU)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MODAL: ADD / EDIT MEDICATION */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-lg w-full text-right max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                <Pill className="w-4 h-4 text-purple-600" />
                <span>{editingMedId ? 'تعديل بيانات العلاج وجدولته' : 'إضافة علاج جديد وجدولة الجرعات'}</span>
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMedication} className="space-y-4 text-xs">
              {/* Patient Dropdown Selector + Quick Add Patient */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-800">
                        اختيار المريض <span className="text-rose-500">*</span>:
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setIsQuickAddPatientOpen((prev) => !prev);
                          setPatientSelectError(null);
                        }}
                        className="text-[11px] font-bold text-sky-700 hover:text-sky-900 cursor-pointer flex items-center gap-1"
                      >
                        <UserPlus className="w-3 h-3" />
                        <span>{isQuickAddPatientOpen ? 'إلغاء الإضافة السريعة' : '+ مريض جديد'}</span>
                      </button>
                    </div>
                    <select
                      value={selectedPatientValue}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPatientSelectError(null);
                        if (val === '__add_new__') {
                          setIsQuickAddPatientOpen(true);
                          setSelectedPatientValue('');
                        } else {
                          setSelectedPatientValue(val);
                          setIsQuickAddPatientOpen(false);
                          const reg = patientById.get(val);
                          if (reg?.bedNumber && !bedNumber) {
                            setBedNumber(reg.bedNumber);
                          }
                        }
                      }}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-purple-500 focus:outline-hidden cursor-pointer"
                    >
                      <option value="">-- اختر المريض من القائمة --</option>
                      {selectablePatientOptions.registered.map((p) => {
                        const meta = [
                          p.age ? `العمر: ${p.age}` : '',
                          p.weight ? `الوزن: ${p.weight}` : '',
                        ]
                          .filter(Boolean)
                          .join('، ');
                        return (
                          <option key={p.id} value={p.id}>
                            {p.name}
                            {meta ? ` (${meta})` : ''}
                          </option>
                        );
                      })}
                      {selectablePatientOptions.legacyNames.map((legacyName) => (
                        <option key={`legacy:${legacyName}`} value={`legacy:${legacyName}`}>
                          {legacyName}
                        </option>
                      ))}
                      <option value="__add_new__">+ إضافة مريض جديد للقائمة...</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">رقم السرير / الردهة:</label>
                    <input
                      type="text"
                      value={bedNumber}
                      onChange={(e) => setBedNumber(e.target.value)}
                      placeholder="مثال: سرير RCU-1"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                {/* Inline Quick Add Patient Box */}
                {isQuickAddPatientOpen && (
                  <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 space-y-2">
                    <div className="text-[11px] font-bold text-sky-900">
                      إضافة مريض جديد إلى قائمة الخفارة واختياره مباشرة:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={quickPatientName}
                        onChange={(e) => {
                          setQuickPatientName(e.target.value);
                          setPatientSelectError(null);
                        }}
                        placeholder="اسم المريض *"
                        className="bg-white border border-sky-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900"
                      />
                      <input
                        type="text"
                        value={quickPatientAge}
                        onChange={(e) => setQuickPatientAge(e.target.value)}
                        placeholder="العمر (اختياري)"
                        className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={quickPatientWeight}
                        onChange={(e) => setQuickPatientWeight(e.target.value)}
                        placeholder="الوزن (اختياري)"
                        className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleQuickAddPatientInModal}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px] cursor-pointer"
                      >
                        حفظ واختيار المريض
                      </button>
                    </div>
                  </div>
                )}

                {patientSelectError && (
                  <div className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                    {patientSelectError}
                  </div>
                )}
              </div>

              {/* Medication Name */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  اسم العلاج <span className="text-rose-500">*</span>:
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: سفترياكزون، براسيتامول، فلاجيل..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                />
              </div>

              {/* Category (Default: Nursing) */}
              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  التصنيف والكادر المسؤول (التمريض هو الافتراضي):
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setCategory('nursing')}
                    className={`p-3 rounded-xl border-2 text-center transition cursor-pointer flex flex-col items-center gap-1 ${
                      category === 'nursing'
                        ? 'border-sky-500 bg-sky-50/80 text-sky-950 font-black'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-bold'
                    }`}
                  >
                    <Stethoscope className="w-4 h-4 text-sky-600" />
                    <span>تمريض (افتراضي)</span>
                    <span className="text-[10px] text-slate-500 font-normal">يُسحب اسم الممرض تلقائياً</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCategory('anesthesia')}
                    className={`p-3 rounded-xl border-2 text-center transition cursor-pointer flex flex-col items-center gap-1 ${
                      category === 'anesthesia'
                        ? 'border-indigo-500 bg-indigo-50/80 text-indigo-950 font-black'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-bold'
                    }`}
                  >
                    <Syringe className="w-4 h-4 text-indigo-600" />
                    <span>تخدير</span>
                    <span className="text-[10px] text-slate-500 font-normal">مساعد التخدير المناوب</span>
                  </button>
                </div>
              </div>

              {/* Initial Time & Frequency */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-800">
                      وقت الجرعة الأولى (12س ص/م) <span className="text-rose-500">*</span>:
                    </label>
                    <button
                      type="button"
                      onClick={() => setInitialTime(shiftStart12h)}
                      className="text-[10px] font-bold text-sky-700 hover:text-sky-900 bg-sky-50 px-2 py-0.5 rounded-md border border-sky-200 cursor-pointer"
                    >
                      بداية الخفارة ({shiftStart12h})
                    </button>
                  </div>
                  <TimePicker12h value={initialTime} onChange={(val) => setInitialTime(val)} />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    التكرار والجدولة <span className="text-rose-500">*</span>:
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as MedicationFrequency)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:ring-2 focus:ring-purple-500 focus:outline-hidden cursor-pointer"
                  >
                    <option value="once">جرعة واحدة فقط</option>
                    <option value="q12h">مرتين في اليوم (كل 12 ساعة)</option>
                    <option value="q8h">ثلاث مرات في اليوم (كل 8 ساعات)</option>
                    <option value="q6h">أربع مرات في اليوم (كل 6 ساعات)</option>
                  </select>
                </div>
              </div>

              {/* Live Dose + On-duty Staff Preview */}
              <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-3">
                <div className="font-bold text-purple-950 text-xs mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                    <span>معاينة الجرعات والكادر المناوب (12 ساعة ص/م):</span>
                  </span>
                  <span className="text-purple-800 font-bold">({livePreviewDoses.length} جرعات)</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {livePreviewDoses.map((d, idx) => {
                    const resolved = resolveDoseStaffTag(currentShift, d.periodIndex, category, staffMap);
                    return (
                      <span
                        key={idx}
                        className={`px-2.5 py-1 rounded-lg border font-bold text-xs shadow-2xs flex items-center gap-1.5 ${
                          resolved.hasMissingNursingStaff
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-white border-purple-200 text-purple-900'
                        }`}
                      >
                        <Clock className="w-3 h-3 text-purple-600" />
                        <span>{formatTime12h(d.doseTime)}</span>
                        <span className="text-sky-700">
                          {resolved.staffTag || '(بدون كادر مناوب)'}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Dosage & Route */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">الجرعة:</label>
                  <input
                    type="text"
                    value={dosage}
                    onChange={(e) => setDosage(e.target.value)}
                    placeholder="مثال: 500 ملغم"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">طريقة الإعطاء:</label>
                  <input
                    type="text"
                    value={route}
                    onChange={(e) => setRoute(e.target.value)}
                    placeholder="مثال: وريدي (IV)"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block font-bold text-slate-700 mb-1">ملاحظات طبية:</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظات إضافية..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-2.5 text-xs"
                />
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingMedId ? 'تحديث وحفظ الجدولة' : 'إضافة وجدولة العلاج تلقائياً'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DELETE MEDICATION CONFIRMATION */}
      {medToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-sm w-full text-right">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-black text-slate-900 text-sm mb-1">تأكيد حذف العلاج</h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              هل أنت متأكد من حذف العلاج <strong>{medToDelete.name}</strong>؟ سيتم إلغاء كافة الجرعات المرتبطة به في هذه الخفارة.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setMedToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer text-xs"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs cursor-pointer text-xs"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: DELETE PATIENT CONFIRMATION */}
      {patientToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-sm w-full text-right">
            <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-black text-slate-900 text-sm mb-1">إزالة المريض من القائمة</h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              هل تريد إزالة <strong>{patientToDelete.name}</strong> من قائمة مرضى الخفارة؟ ستبقى العلاجات السابقة إن وجدت محفوظة باسم المريض.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPatientToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold hover:bg-slate-100 cursor-pointer text-xs"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleDeletePatientConfirm}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs cursor-pointer text-xs"
              >
                تأكيد الإزالة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
