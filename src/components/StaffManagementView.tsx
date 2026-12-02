import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { StaffMember, Role, QualificationLevel } from '../types';
import { generateShiftSchedule } from '../utils/fairnessEngine';
import {
  Users,
  UserPlus,
  Trash2,
  Edit2,
  Phone,
  Search,
  CheckCircle2,
  UserX,
  ArrowRightLeft,
  Copy,
  Check,
  Clock,
  Sparkles,
  ShieldCheck,
  Share2,
  HeartHandshake,
  Link2,
  Unlink,
  Layers,
  Award,
} from 'lucide-react';

export const StaffManagementView: React.FC = () => {
  const {
    database,
    addStaffMember,
    updateStaffMember,
    deleteStaffMember,
    staffPairs,
    linkStaffPair,
    unlinkStaffPair,
    syncSupportTeamsFromPairs,
    supportTeams,
    currentShift,
    isSupervisorMode,
    isReadOnlyMode,
  } = useApp();

  // 1. تحميل الكادر من localStorage عند فتح الصفحة أو عمل Refresh
  const [staffList, setStaffList] = useState<StaffMember[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedStaff = localStorage.getItem('hospital_staff');
        if (savedStaff) {
          const parsed = JSON.parse(savedStaff);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((s: any) => ({
              id: String(s.id),
              name: s.name,
              role: s.role === 'nursing' ? 'nurse' : s.role === 'anesthesia' ? 'anesthetist' : s.role,
              qualification: s.qualification || 'senior',
              phone: s.phone || '',
              isActive: s.isActive !== false,
              totalWorkHours: s.totalHours ?? s.totalWorkHours ?? 0,
              totalHours: s.totalHours ?? s.totalWorkHours ?? 0,
              totalExtraCoverageHours: s.totalExtraCoverageHours || 0,
              totalCriticalHours: s.totalCriticalHours || 0,
              lateNightPeriodsCount: s.lateNightPeriodsCount || 0,
              shiftsAttendedCount: s.shiftsAttendedCount || 0,
              handoverOfficerCount: s.handoverOfficerCount || 0,
              consecutiveShiftsWithCritical: s.consecutiveShiftsWithCritical || 0,
              notes: s.notes || '',
            }));
          }
        }
      } catch (err) {
        console.warn('Could not read hospital_staff from localStorage:', err);
      }
    }
    return database.staff;
  });

  // Keep staffList in sync if database.staff changes from external import/sync
  useEffect(() => {
    if (database.staff.length > 0 && staffList.length === 0) {
      setStaffList(database.staff);
    }
  }, [database.staff]);

  // 2. تحديث التخزين المحلي تلقائياً عند تغيير قائمة الكادر
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('hospital_staff', JSON.stringify(staffList));
    }
  }, [staffList]);

  // Form states
  const [name, setName] = useState('');
  const [role, setRole] = useState<'nursing' | 'anesthesia'>('nursing');
  const [qualification, setQualification] = useState<QualificationLevel>('senior');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [staffToDelete, setStaffToDelete] = useState<StaffMember | null>(null);

  // Filter & Search states
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'nursing' | 'anesthesia'>('all');

  // Active view tab: staff list vs Shift A / Shift B schedule generator vs Pairs
  const [activeTab, setActiveTab] = useState<'management' | 'generator' | 'pairs'>('management');

  // Pairing states (دمج ممرض مع اختصاصي تخدير كزوج/ثنائي ثابت)
  const [selectedNurseForPair, setSelectedNurseForPair] = useState('');
  const [selectedAnesForPair, setSelectedAnesForPair] = useState('');
  const [pairAlias, setPairAlias] = useState('');
  const [pairFeedback, setPairFeedback] = useState<string | null>(null);

  const handleCreatePair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedNurseForPair || !selectedAnesForPair) {
      setPairFeedback('يرجى اختيار ممرض ومساعد تخدير لتكوين الثنائي');
      return;
    }

    await linkStaffPair(selectedNurseForPair, selectedAnesForPair, pairAlias);
    const n = staffList.find((s) => s.id === selectedNurseForPair);
    const a = staffList.find((s) => s.id === selectedAnesForPair);
    setPairFeedback(`تم بنجاح ربط الثنائي: ${n?.name || ''} و ${a?.name || ''} ككتلة واحدة`);
    setSelectedNurseForPair('');
    setSelectedAnesForPair('');
    setPairAlias('');
    setTimeout(() => setPairFeedback(null), 4000);
  };

  const handleUnlink = async (pairId: string) => {
    await unlinkStaffPair(pairId);
    setPairFeedback('تم فك ارتباط الثنائي بنجاح وإعادتهما كأفراد منفصلين');
    setTimeout(() => setPairFeedback(null), 4000);
  };

  // ==========================================
  // 1. تحديد الموظفين المجازين (Vacation List)
  // ==========================================
  const [vacationList, setVacationList] = useState<string[]>(() => {
    // By default, initialize with currentShift leaves if any
    if (currentShift?.leaves && currentShift.leaves.length > 0) {
      return currentShift.leaves.map((l) => l.employeeId);
    }
    return [];
  });

  // ==========================================
  // 2. تصفية الكادر المتاح للمناوبة استناداً للمجازين
  // ==========================================
  const activeStaff = staffList.filter((staff) => !vacationList.includes(String(staff.id)));

  // Shift schedule results
  const [scheduleResult, setScheduleResult] = useState<{
    shiftA: StaffMember[];
    shiftB: StaffMember[];
  } | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // Helper history object mapping staffId to totalHours
  const historyMap = staffList.reduce((acc, curr) => {
    acc[curr.id] = { totalHours: curr.totalWorkHours ?? curr.totalHours ?? 0 };
    return acc;
  }, {} as Record<string, { totalHours: number }>);

  // 3. دالة إضافة كادر جديد
  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const normalizedRole: Role = role === 'nursing' ? 'nurse' : 'anesthetist';

    if (editingId) {
      // Editing existing staff
      const updated = staffList.map((s) =>
        s.id === editingId
          ? {
              ...s,
              name: name.trim(),
              role: normalizedRole,
              qualification,
              phone: phone.trim(),
              notes: notes.trim(),
            }
          : s
      );
      setStaffList(updated);
      await updateStaffMember(
        editingId,
        {
          name: name.trim(),
          role: normalizedRole,
          qualification,
          phone: phone.trim(),
          notes: notes.trim(),
        },
        `تحديث بيانات الموظف ${name}`
      );
      setEditingId(null);
    } else {
      // Creating new staff member
      const newStaffId = String(Date.now());
      const newStaff: StaffMember = {
        id: newStaffId,
        name: name.trim(),
        role: normalizedRole,
        qualification,
        phone: phone.trim(),
        isActive: true,
        totalWorkHours: 0,
        totalHours: 0,
        totalExtraCoverageHours: 0,
        totalCriticalHours: 0,
        lateNightPeriodsCount: 0,
        shiftsAttendedCount: 0,
        handoverOfficerCount: 0,
        consecutiveShiftsWithCritical: 0,
        notes: notes.trim(),
      };

      setStaffList((prev) => [...prev, newStaff]);
      await addStaffMember(newStaff);
    }

    // Reset form
    setName('');
    setRole('nursing');
    setPhone('');
    setNotes('');
    setShowAdvancedFields(false);
  };

  // 4. دالة حذف موظف
  const handleDeleteStaff = async (id: string | number) => {
    const idStr = String(id);
    setStaffList((prev) => prev.filter((item) => String(item.id) !== idStr));
    setVacationList((prev) => prev.filter((vid) => vid !== idStr));
    await deleteStaffMember(idStr);
  };

  const handleEditClick = (staff: StaffMember) => {
    setEditingId(staff.id);
    setName(staff.name);
    setRole(staff.role === 'anesthetist' || (staff.role as string) === 'anesthesia' ? 'anesthesia' : 'nursing');
    setQualification(staff.qualification || 'senior');
    setPhone(staff.phone || '');
    setNotes(staff.notes || '');
    setShowAdvancedFields(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Toggle vacation status for a staff member
  const toggleVacation = (id: string) => {
    setVacationList((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Run shift schedule generation
  const handleGenerateShiftSchedule = () => {
    const result = generateShiftSchedule(activeStaff, historyMap);
    setScheduleResult(result);
  };

  // Counts
  const nursesCount = staffList.filter((s) => s.role === 'nurse' || (s.role as string) === 'nursing').length;
  const anestheticsCount = staffList.filter((s) => s.role === 'anesthetist' || (s.role as string) === 'anesthesia').length;

  const filteredStaff = staffList.filter((s) => {
    const isNurse = s.role === 'nurse' || (s.role as string) === 'nursing';
    const matchesRole =
      roleFilter === 'all' ||
      (roleFilter === 'nursing' && isNurse) ||
      (roleFilter === 'anesthesia' && !isNurse);
    const matchesSearch =
      s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.phone && s.phone.includes(searchTerm));
    return matchesRole && matchesSearch;
  });

  // Format WhatsApp message for Shift A & B (clean plain text without emojis or decorative symbols)
  const copyShiftScheduleWhatsApp = () => {
    if (!scheduleResult) return;

    const shiftANurses = scheduleResult.shiftA.filter((s) => s.role === 'nurse' || (s.role as string) === 'nursing');
    const shiftAAnes = scheduleResult.shiftA.filter((s) => s.role === 'anesthetist' || (s.role as string) === 'anesthesia');
    const shiftBNurses = scheduleResult.shiftB.filter((s) => s.role === 'nurse' || (s.role as string) === 'nursing');
    const shiftBAnes = scheduleResult.shiftB.filter((s) => s.role === 'anesthetist' || (s.role as string) === 'anesthesia');

    const vacationStaffNames = staffList
      .filter((s) => vacationList.includes(String(s.id)))
      .map((s) => s.name);

    const lines: string[] = [];
    lines.push(`جدول توزيع المناوبات المتوازنة (Shift A و Shift B)`);
    lines.push(`${database.settings.hospitalName} - ${database.settings.departmentName}`);
    lines.push(`التاريخ: ${new Date().toLocaleDateString('ar-IQ')}`);
    lines.push('');
    lines.push(`مناوبة (Shift A) - ${scheduleResult.shiftA.length} كادر`);
    lines.push(`تمريض (${shiftANurses.length}):`);
    shiftANurses.forEach((s, idx) => {
      lines.push(`${idx + 1}. ${s.name} (${s.totalWorkHours}س)`);
    });
    lines.push(`تخدير (${shiftAAnes.length}):`);
    shiftAAnes.forEach((s, idx) => {
      lines.push(`${idx + 1}. ${s.name} (${s.totalWorkHours}س)`);
    });
    lines.push('');
    lines.push(`مناوبة (Shift B) - ${scheduleResult.shiftB.length} كادر`);
    lines.push(`تمريض (${shiftBNurses.length}):`);
    shiftBNurses.forEach((s, idx) => {
      lines.push(`${idx + 1}. ${s.name} (${s.totalWorkHours}س)`);
    });
    lines.push(`تخدير (${shiftBAnes.length}):`);
    shiftBAnes.forEach((s, idx) => {
      lines.push(`${idx + 1}. ${s.name} (${s.totalWorkHours}س)`);
    });

    if (vacationStaffNames.length > 0) {
      lines.push('');
      lines.push(`الموظفون المجازون (${vacationStaffNames.length}):`);
      vacationStaffNames.forEach((name) => {
        lines.push(name);
      });
    }

    navigator.clipboard.writeText(lines.join('\n'));
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 3000);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-lg font-black text-slate-900">إدارة كادر الخفارة</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-bold">
              إجمالي الكادر: {staffList.length}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
              محفوظ في الذاكرة (localStorage)
            </span>
          </div>
          <p className="text-xs text-slate-500 font-medium">
            إضافة وإدارة موظفي التمريض والتخدير مع استبعاد المجازين وموازنة توزيع المناوبات (Shift A & Shift B) بالتساوي.
          </p>
        </div>

        {/* View Switcher Tabs */}
        <div className="flex flex-wrap items-center bg-slate-100 p-1 rounded-xl self-start md:self-auto gap-1">
          <button
            onClick={() => setActiveTab('management')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'management'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-sky-600" />
            <span>إدارة الكادر ({staffList.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('pairs')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'pairs'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <HeartHandshake className="w-3.5 h-3.5 text-pink-600" />
            <span>الثنائيات الثابتة ({staffPairs.length})</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('generator');
              if (!scheduleResult && activeStaff.length > 0) {
                const res = generateShiftSchedule(activeStaff, historyMap);
                setScheduleResult(res);
              }
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'generator'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-600" />
            <span>توزيع المناوبتين (Shift A & B)</span>
          </button>
        </div>
      </div>

      {activeTab === 'management' && (
        <>
          {/* Quick Stats Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center font-bold">
                  م
                </div>
                <div>
                  <div className="font-bold text-slate-900 text-sm">ممرضو القسم (Nursing)</div>
                  <div className="text-xs text-slate-500">العدد المسجل: {nursesCount} موظف</div>
                </div>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700">
                {nursesCount} تمريض
              </span>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                  ت
                </div>
                <div>
                  <div className="font-bold text-slate-900 text-sm">مساعدو التخدير (Anesthesia)</div>
                  <div className="text-xs text-slate-500">العدد المسجل: {anestheticsCount} موظف</div>
                </div>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700">
                {anestheticsCount} تخدير
              </span>
            </div>
          </div>

          {/* نموذج إضافة كادر جديد (تم الإبقاء عليه فقط — تم إلغاء زر تحميل الكادر الأساسي تماماً) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
              <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-sky-600" />
                <span>{editingId ? 'تعديل بيانات الموظف' : 'إضافة كادر جديد'}</span>
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setName('');
                    setPhone('');
                    setNotes('');
                  }}
                  className="text-xs text-slate-400 hover:text-slate-700 font-bold"
                >
                  إلغاء التعديل
                </button>
              )}
            </div>

            <form onSubmit={handleAddStaff} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* 1. اسم الموظف */}
                <div>
                  <label className="block font-bold text-slate-700 text-xs mb-1">اسم الموظف *</label>
                  <input
                    type="text"
                    placeholder="اسم الموظف"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden focus:bg-white transition"
                  />
                </div>

                {/* 2. تخصص الموظف: تمريض أو تخدير */}
                <div>
                  <label className="block font-bold text-slate-700 text-xs mb-1">الدور / التخصص *</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as 'nursing' | 'anesthesia')}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden focus:bg-white transition font-medium"
                  >
                    <option value="nursing">تمريض</option>
                    <option value="anesthesia">تخدير</option>
                  </select>
                </div>

                {/* 3. زر الإضافة */}
                <div className="flex items-end gap-2">
                  <button
                    type="submit"
                    className="flex-1 bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white font-bold py-2 px-4 rounded-xl text-xs transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{editingId ? 'حفظ التعديلات' : 'إضافة كادر جديد'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAdvancedFields(!showAdvancedFields)}
                    className="py-2 px-3 text-[11px] font-bold text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer shrink-0"
                    title="بيانات إضافية كالهاتف والتأهيل"
                  >
                    {showAdvancedFields ? 'إخفاء الإضافي' : 'تفاصيل إضافية'}
                  </button>
                </div>
              </div>

              {/* تفاصيل اختيارية إضافية (هاتف، تأهيل، ملاحظات) */}
              {showAdvancedFields && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs animate-in fade-in duration-150">
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">التأهيل المهني</label>
                    <select
                      value={qualification}
                      onChange={(e) => setQualification(e.target.value as QualificationLevel)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                    >
                      <option value="specialist">أخصائي (Specialist)</option>
                      <option value="senior">أقدم / أول (Senior)</option>
                      <option value="certified">معتمد (Certified)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-600 mb-1">رقم الهاتف (اختياري)</label>
                    <input
                      type="text"
                      placeholder="05XXXXXXXX"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-600 mb-1">ملاحظات إدارية</label>
                    <input
                      type="text"
                      placeholder="ملاحظات حول المهام أو الخبرة..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                    />
                  </div>
                </div>
              )}
            </form>
          </div>

          {/* Filter and Search Bar */}
          <div className="bg-white rounded-2xl p-4 shadow-xs border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-1 w-full sm:w-auto">
              <button
                onClick={() => setRoleFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  roleFilter === 'all' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                الكل ({staffList.length})
              </button>
              <button
                onClick={() => setRoleFilter('nursing')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  roleFilter === 'nursing' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                تمريض ({nursesCount})
              </button>
              <button
                onClick={() => setRoleFilter('anesthesia')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  roleFilter === 'anesthesia' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                تخدير ({anestheticsCount})
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="بحث بالاسم أو الهاتف..."
                className="w-full pr-9 pl-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:bg-white"
              />
            </div>
          </div>

          {/* عرض قائمة الكادر الحالي */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-sm">
                قائمة الكادر الحالي ({staffList.length})
              </h3>
              <span className="text-[11px] text-slate-400">
                يتم التحديث والتخزين في الذاكرة المحلية تلقائياً
              </span>
            </div>

            {staffList.length === 0 ? (
              <div className="text-center py-8 bg-slate-50 rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                لا يوجد موظفون مضافون حالياً. أضف موظفاً جديداً من النموذج أعلاه للبدء.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredStaff.map((staff) => {
                  const isNurse = staff.role === 'nurse' || (staff.role as string) === 'nursing';
                  return (
                    <div
                      key={staff.id}
                      className="bg-slate-50/80 hover:bg-white border border-slate-200 hover:border-sky-300 rounded-xl p-3.5 transition flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-xs ${
                                isNurse ? 'bg-sky-100 text-sky-800' : 'bg-indigo-100 text-indigo-800'
                              }`}
                            >
                              {isNurse ? 'م' : 'ت'}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 text-xs sm:text-sm">
                                {staff.name} - ({isNurse ? 'تمريض' : 'تخدير'})
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {staff.qualification === 'specialist' ? 'أخصائي' : staff.qualification === 'senior' ? 'أقدم' : 'معتمد'}
                                {staff.phone && ` • ${staff.phone}`}
                              </div>
                            </div>
                          </div>

                          {!isReadOnlyMode && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditClick(staff)}
                                className="p-1 text-slate-400 hover:text-sky-600 rounded-md transition cursor-pointer"
                                title="تعديل الموظف"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setStaffToDelete(staff)}
                                className="px-2 py-1 text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg text-xs font-bold transition cursor-pointer"
                                title="حذف الموظف"
                              >
                                حذف
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Fixed Pair Badge */}
                        {staff.pairedWithName && (
                          <div className="mt-2.5 flex items-center justify-between px-2.5 py-1 rounded-lg bg-pink-50 border border-pink-200 text-pink-900 text-[11px] font-bold">
                            <span className="flex items-center gap-1.5 truncate">
                              <HeartHandshake className="w-3.5 h-3.5 text-pink-600 shrink-0" />
                              <span>ثنائي ثابت مع: {staff.pairedWithName}</span>
                            </span>
                            <span className="text-[10px] text-pink-600 font-semibold bg-white/70 px-1.5 py-0.5 rounded-md">
                              كتلة واحدة
                            </span>
                          </div>
                        )}

                        {/* Balance tags */}
                        <div className="flex items-center gap-2 mt-3 text-[11px] font-semibold text-slate-600">
                          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700">
                            رصيد الساعات: <strong className="text-slate-900">{staff.totalWorkHours}س</strong>
                          </span>
                          {staff.totalCriticalHours > 0 && (
                            <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                              حرج: {staff.totalCriticalHours}س
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* ======================================================== */}
      {/* مولد وتوزيع المناوبتين المتوازنتين (Shift A & Shift B) */}
      {/* ======================================================== */}
      {activeTab === 'generator' && (
        <div className="space-y-6">
          {/* Card: 1. تحديد الموظفين المجازين */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <UserX className="w-4 h-4 text-rose-600" />
                  <span>1. تحديد الموظفين المجازين (Vacation List)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  اضغط على اسم الموظف لاستبعاده من جدول المناوبة القادمة بسبب إجازة اعتيادية أو مرضية.
                </p>
              </div>

              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                  المجازون: {vacationList.length}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                  الكادر المتاح: {activeStaff.length}
                </span>
              </div>
            </div>

            {/* Vacation Selection Tag Chips */}
            <div className="flex flex-wrap gap-2">
              {staffList.map((staff) => {
                const isVacation = vacationList.includes(String(staff.id));
                const isNurse = staff.role === 'nurse' || (staff.role as string) === 'nursing';
                return (
                  <button
                    key={staff.id}
                    type="button"
                    onClick={() => toggleVacation(String(staff.id))}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                      isVacation
                        ? 'bg-rose-100 text-rose-800 border-rose-300 ring-2 ring-rose-200'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <span>{staff.name}</span>
                    <span className="text-[10px] opacity-75">
                      ({isNurse ? 'تمريض' : 'تخدير'})
                    </span>
                    {isVacation ? (
                      <span className="text-[10px] px-1 rounded bg-rose-200 text-rose-900 font-black">
                        مجاز
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">
                        {staff.totalWorkHours}س
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Quick reset/clear button */}
            {vacationList.length > 0 && (
              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  تم استبعاد ({vacationList.length}) موظفين تلقائياً من خوارزمية التوزيع.
                </span>
                <button
                  type="button"
                  onClick={() => setVacationList([])}
                  className="text-xs text-rose-600 hover:text-rose-800 font-bold"
                >
                  إعادة تعيين (لا يوجد مجازون)
                </button>
              </div>
            )}
          </div>

          {/* Generator Action & Active Staff Summary */}
          <div className="bg-gradient-to-r from-sky-600 to-indigo-700 rounded-2xl p-5 text-white flex flex-col sm:flex-row items-center justify-between gap-4 shadow-md">
            <div>
              <h3 className="font-black text-base flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-sky-200" />
                <span>2. تصفية الكادر وتوليد المناوبتين (Shift A & Shift B)</span>
              </h3>
              <p className="text-xs text-sky-100 mt-1">
                توزيع عادل يوازن التمريض والتخدير بالتساوي ويفرز حسب الأقل ساعات لتجنب تكرار الخفارة.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerateShiftSchedule}
                className="px-4 py-2.5 rounded-xl bg-white text-sky-950 font-black text-xs hover:bg-sky-50 shadow-sm transition flex items-center gap-2 cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4 text-sky-600" />
                <span>توليد وتوزيع المناوبتين الآن</span>
              </button>

              {scheduleResult && (
                <button
                  type="button"
                  onClick={copyShiftScheduleWhatsApp}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-500/40 hover:bg-sky-500/60 text-white font-bold text-xs transition flex items-center gap-1.5 cursor-pointer border border-sky-300/40"
                  title="نسخ ملخص الجدول لمشاركته في واتساب"
                >
                  {isCopied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
                  <span>{isCopied ? 'تم النسخ!' : 'نسخ لواتساب'}</span>
                </button>
              )}
            </div>
          </div>

          {/* 3. نتائج تقسيم المناوبتين بالتساوي */}
          {scheduleResult && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-in fade-in duration-200">
              {/* Shift A Card */}
              <div className="bg-white rounded-2xl p-5 border-2 border-sky-200 shadow-sm">
                <div className="flex items-center justify-between pb-3 border-b border-sky-100 mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center font-black text-xs">
                      A
                    </div>
                    <div>
                      <h4 className="font-black text-slate-900 text-sm">مناوبة (Shift A)</h4>
                      <div className="text-[11px] text-slate-500">الفريق الأول المتوازن</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 text-xs font-bold border border-sky-200">
                    {scheduleResult.shiftA.length} كادر
                  </span>
                </div>

                {/* Role Lists for Shift A */}
                <div className="space-y-3">
                  <div>
                    <span className="text-[11px] font-bold text-slate-400 block mb-1">
                      تمريض ({scheduleResult.shiftA.filter((s) => s.role === 'nurse' || (s.role as string) === 'nursing').length}):
                    </span>
                    <ul className="space-y-1.5">
                      {scheduleResult.shiftA
                        .filter((s) => s.role === 'nurse' || (s.role as string) === 'nursing')
                        .map((s, idx) => (
                          <li
                            key={s.id}
                            className="flex items-center justify-between p-2 rounded-lg bg-slate-50 text-xs font-medium"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-800">
                                {idx + 1}. {s.name}
                              </span>
                              {s.pairedWithName && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-pink-100 text-pink-800 font-bold inline-flex items-center gap-1">
                                  <HeartHandshake className="w-3 h-3 text-pink-600" />
                                  <span>ثنائي مع {s.pairedWithName}</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500">
                              رصيد سابق: {s.totalWorkHours}س
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-slate-400 block mb-1">
                      تخدير ({scheduleResult.shiftA.filter((s) => s.role === 'anesthetist' || (s.role as string) === 'anesthesia').length}):
                    </span>
                    <ul className="space-y-1.5">
                      {scheduleResult.shiftA
                        .filter((s) => s.role === 'anesthetist' || (s.role as string) === 'anesthesia')
                        .map((s, idx) => (
                          <li
                            key={s.id}
                            className="flex items-center justify-between p-2 rounded-lg bg-indigo-50/60 text-xs font-medium"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-indigo-950">
                                {idx + 1}. {s.name}
                              </span>
                              {s.pairedWithName && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-pink-100 text-pink-800 font-bold inline-flex items-center gap-1">
                                  <HeartHandshake className="w-3 h-3 text-pink-600" />
                                  <span>ثنائي مع {s.pairedWithName}</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-indigo-700">
                              رصيد سابق: {s.totalWorkHours}س
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>مجموع ساعات الفريق السابقة:</span>
                  <span className="font-black text-slate-800">
                    {scheduleResult.shiftA.reduce((sum, s) => sum + (s.totalWorkHours || 0), 0)} ساعة
                  </span>
                </div>
              </div>

              {/* Shift B Card */}
              <div className="bg-white rounded-2xl p-5 border-2 border-indigo-200 shadow-sm">
                <div className="flex items-center justify-between pb-3 border-b border-indigo-100 mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-black text-xs">
                      B
                    </div>
                    <div>
                      <h4 className="font-black text-slate-900 text-sm">مناوبة (Shift B)</h4>
                      <div className="text-[11px] text-slate-500">الفريق الثاني المتوازن</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-xs font-bold border border-indigo-200">
                    {scheduleResult.shiftB.length} كادر
                  </span>
                </div>

                {/* Role Lists for Shift B */}
                <div className="space-y-3">
                  <div>
                    <span className="text-[11px] font-bold text-slate-400 block mb-1">
                      تمريض ({scheduleResult.shiftB.filter((s) => s.role === 'nurse' || (s.role as string) === 'nursing').length}):
                    </span>
                    <ul className="space-y-1.5">
                      {scheduleResult.shiftB
                        .filter((s) => s.role === 'nurse' || (s.role as string) === 'nursing')
                        .map((s, idx) => (
                          <li
                            key={s.id}
                            className="flex items-center justify-between p-2 rounded-lg bg-slate-50 text-xs font-medium"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-800">
                                {idx + 1}. {s.name}
                              </span>
                              {s.pairedWithName && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-pink-100 text-pink-800 font-bold inline-flex items-center gap-1">
                                  <HeartHandshake className="w-3 h-3 text-pink-600" />
                                  <span>ثنائي مع {s.pairedWithName}</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-slate-500">
                              رصيد سابق: {s.totalWorkHours}س
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold text-slate-400 block mb-1">
                      تخدير ({scheduleResult.shiftB.filter((s) => s.role === 'anesthetist' || (s.role as string) === 'anesthesia').length}):
                    </span>
                    <ul className="space-y-1.5">
                      {scheduleResult.shiftB
                        .filter((s) => s.role === 'anesthetist' || (s.role as string) === 'anesthesia')
                        .map((s, idx) => (
                          <li
                            key={s.id}
                            className="flex items-center justify-between p-2 rounded-lg bg-indigo-50/60 text-xs font-medium"
                          >
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-indigo-950">
                                {idx + 1}. {s.name}
                              </span>
                              {s.pairedWithName && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-pink-100 text-pink-800 font-bold inline-flex items-center gap-1">
                                  <HeartHandshake className="w-3 h-3 text-pink-600" />
                                  <span>ثنائي مع {s.pairedWithName}</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-indigo-700">
                              رصيد سابق: {s.totalWorkHours}س
                            </span>
                          </li>
                        ))}
                    </ul>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>مجموع ساعات الفريق السابقة:</span>
                  <span className="font-black text-slate-800">
                    {scheduleResult.shiftB.reduce((sum, s) => sum + (s.totalWorkHours || 0), 0)} ساعة
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* تبويب إدارة الثنائيات الثابتة (Fixed Pairs) */}
      {/* ======================================================== */}
      {activeTab === 'pairs' && (
        <div className="space-y-6">
          {/* Top Banner Card for Pairs */}
          <div className="bg-gradient-to-r from-pink-500/10 via-rose-500/5 to-purple-500/10 border border-pink-200 rounded-2xl p-5 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <div className="w-8 h-8 rounded-xl bg-pink-600 text-white flex items-center justify-center shadow-xs">
                    <HeartHandshake className="w-4 h-4" />
                  </div>
                  <h3 className="font-black text-slate-900 text-base">
                    نظام الثنائيات الثابتة (Pairs Management)
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-pink-100 text-pink-800 text-xs font-bold border border-pink-200">
                    {staffPairs.length} ثنائيات معتمدة
                  </span>
                </div>
                <p className="text-xs text-slate-600 font-medium leading-relaxed max-w-3xl">
                  دمج كل موظف تمريض مع اختصاصي تخدير كفريق أو زوج ثابت لا ينفصل بناءً على رغبتهم الشخصية.
                  يتعامل معهما الگوريثم التوزيع العادل ككتلة واحدة في نفس الشفت والفترات، كما يُعتمدان تلقائياً كتيم إسناد للطوارئ وتسجيل علامة العمل الإضافي لهما معاً.
                </p>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await syncSupportTeamsFromPairs();
                  setPairFeedback('تمت مزامنة كافة الثنائيات المعتمدة كـ تيمات إسناد للطوارئ بنجاح');
                  setTimeout(() => setPairFeedback(null), 4000);
                }}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-pink-50 text-pink-700 font-bold text-xs border border-pink-300 shadow-2xs transition cursor-pointer self-start md:self-auto shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-pink-600" />
                <span>مزامنة الثنائيات مع كادر الإسناد</span>
              </button>
            </div>

            {/* Invariant Highlights */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-pink-200/60 text-xs">
              <div className="bg-white/80 backdrop-blur-xs p-2.5 rounded-xl border border-pink-100">
                <span className="font-bold text-pink-900 block mb-0.5">🔗 ربط ثنائي لا ينفصل</span>
                <span className="text-[11px] text-slate-500">ممرض + مساعد تخدير كوحدة ثابتة في كافة الجداول.</span>
              </div>
              <div className="bg-white/80 backdrop-blur-xs p-2.5 rounded-xl border border-pink-100">
                <span className="font-bold text-pink-900 block mb-0.5">⚖️ معادلة الـ 18 ساعة (5 ثنائيات)</span>
                <span className="text-[11px] text-slate-500">4 ثنائيات تعمل 4 ساعات، وثنائي واحد يعمل ساعتين فقط.</span>
              </div>
              <div className="bg-white/80 backdrop-blur-xs p-2.5 rounded-xl border border-pink-100">
                <span className="font-bold text-pink-900 block mb-0.5">🌙 الفترة الحرجة (4:00 - 6:00 ص)</span>
                <span className="text-[11px] text-slate-500">تُعطى حصرياً للثنائي ذو الساعتين وتُدوّر في كل خفارة.</span>
              </div>
              <div className="bg-white/80 backdrop-blur-xs p-2.5 rounded-xl border border-pink-100">
                <span className="font-bold text-pink-900 block mb-0.5">🏖️ دمج الإجازات التلقائي</span>
                <span className="text-[11px] text-slate-500">استبعاد المجاز ودمج الشريك المتبقي في (تيم مؤقت).</span>
              </div>
            </div>
          </div>

          {/* Feedback Alert */}
          {pairFeedback && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-bold text-emerald-800 flex items-center justify-between animate-in fade-in">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{pairFeedback}</span>
              </div>
              <button
                onClick={() => setPairFeedback(null)}
                className="text-emerald-600 hover:text-emerald-900 font-black"
              >
                ✕
              </button>
            </div>
          )}

          {/* Form to Create / Link Pair */}
          {!isReadOnlyMode && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-pink-600" />
                  <span>دمج وربط ثنائي ثابت جديد (ممرض + تخدير)</span>
                </h4>
                <span className="text-xs text-slate-400">
                  يمكن تعديل أو فك ارتباط الثنائي في أي وقت
                </span>
              </div>

              <form onSubmit={handleCreatePair} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* Select Nurse */}
                  <div>
                    <label className="block font-bold text-slate-700 text-xs mb-1.5">
                      1. اختر موظف التمريض *
                    </label>
                    <select
                      value={selectedNurseForPair}
                      onChange={(e) => setSelectedNurseForPair(e.target.value)}
                      required
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold focus:ring-2 focus:ring-pink-500 focus:outline-hidden"
                    >
                      <option value="">-- اختر من كادر التمريض --</option>
                      {staffList
                        .filter((s) => s.role === 'nurse' || (s.role as string) === 'nursing')
                        .map((nurse) => {
                          const isAlreadyPaired = !!nurse.pairedWithId;
                          return (
                            <option key={nurse.id} value={nurse.id}>
                              {nurse.name} {isAlreadyPaired ? `(مرتبط حالياً مع ${nurse.pairedWithName})` : '(متاح للربط)'}
                            </option>
                          );
                        })}
                    </select>
                  </div>

                  {/* Select Anesthetist */}
                  <div>
                    <label className="block font-bold text-slate-700 text-xs mb-1.5">
                      2. اختر اختصاصي / مساعد التخدير *
                    </label>
                    <select
                      value={selectedAnesForPair}
                      onChange={(e) => setSelectedAnesForPair(e.target.value)}
                      required
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold focus:ring-2 focus:ring-pink-500 focus:outline-hidden"
                    >
                      <option value="">-- اختر من كادر التخدير --</option>
                      {staffList
                        .filter((s) => s.role === 'anesthetist' || (s.role as string) === 'anesthesia')
                        .map((anes) => {
                          const isAlreadyPaired = !!anes.pairedWithId;
                          return (
                            <option key={anes.id} value={anes.id}>
                              {anes.name} {isAlreadyPaired ? `(مرتبط حالياً مع ${anes.pairedWithName})` : '(متاح للربط)'}
                            </option>
                          );
                        })}
                    </select>
                  </div>

                  {/* Pair Title / Alias (Optional) */}
                  <div>
                    <label className="block font-bold text-slate-700 text-xs mb-1.5">
                      3. مسمى الثنائي (اختياري)
                    </label>
                    <input
                      type="text"
                      placeholder="مثال: فريق الوفاق، الزوجان، أو اتركه تلقائياً"
                      value={pairAlias}
                      onChange={(e) => setPairAlias(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-pink-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
                  <p className="text-[11px] text-slate-500">
                    💡 عند الضغط على "ربط الثنائي"، سيتم دمج الطرفين فوراً وتسجيلهما كثيم إسناد معتمد في قاعدة البيانات وتحديث التخزين المحلي.
                  </p>

                  <button
                    type="submit"
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-pink-600 hover:bg-pink-700 active:bg-pink-800 text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-2 cursor-pointer shrink-0"
                  >
                    <HeartHandshake className="w-4 h-4" />
                    <span>ربط الثنائي الثابت الآن</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* List of Established Pairs */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-600" />
                <span>قائمة الثنائيات الثابتة المعتمدة في القسم ({staffPairs.length})</span>
              </h4>
              <span className="text-xs text-slate-400">
                توزع هذه الثنائيات معاً في المناوبات الـ 9
              </span>
            </div>

            {staffPairs.length === 0 ? (
              <div className="py-10 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-500 text-xs">
                <HeartHandshake className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="font-bold text-slate-700">لا توجد ثنائيات ثابتة مسجلة بعد</p>
                <p className="text-[11px] text-slate-400 mt-1 max-w-md mx-auto">
                  اختر موظف تمريض ومساعد تخدير من النموذج أعلاه لدمجهما في ثنائي لا ينفصل بناءً على رغبتهما المشتركة.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {staffPairs.map((pair, idx) => {
                  const nurseStaff = staffList.find((s) => s.id === pair.nurseId);
                  const anesStaff = staffList.find((s) => s.id === pair.anesthetistId);

                  // Support team usage count
                  const linkedSupportTeam = supportTeams.find(
                    (t) =>
                      (t.member1 === pair.nurseName && t.member2 === pair.anesthetistName) ||
                      (t.member1 === pair.anesthetistName && t.member2 === pair.nurseName) ||
                      (t.names.includes(pair.nurseName) && t.names.includes(pair.anesthetistName))
                  );

                  return (
                    <div
                      key={pair.id}
                      className="bg-gradient-to-b from-white to-pink-50/20 border-2 border-pink-200/80 hover:border-pink-300 rounded-2xl p-4 shadow-2xs hover:shadow-xs transition"
                    >
                      {/* Pair Header */}
                      <div className="flex items-start justify-between gap-2 pb-3 border-b border-pink-100">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-pink-100 text-pink-700 font-black text-xs flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <div>
                            <h5 className="font-black text-slate-900 text-sm">
                              {pair.aliasName || `${pair.nurseName} & ${pair.anesthetistName}`}
                            </h5>
                            <span className="text-[10px] text-slate-400">
                              تاريخ التأسيس: {pair.createdAt ? new Date(pair.createdAt).toLocaleDateString('ar-IQ') : 'معتمد'}
                            </span>
                          </div>
                        </div>

                        {!isReadOnlyMode && (
                          <button
                            type="button"
                            onClick={() => handleUnlink(pair.id)}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                            title="فك ارتباط الثنائي"
                          >
                            <Unlink className="w-3 h-3" />
                            <span>فك الارتباط</span>
                          </button>
                        )}
                      </div>

                      {/* Two Members Display Side by Side */}
                      <div className="grid grid-cols-2 gap-2 my-3">
                        {/* Nurse Column */}
                        <div className="p-2.5 bg-sky-50/70 rounded-xl border border-sky-100">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-bold text-sky-700 bg-sky-100 px-1.5 py-0.2 rounded-md">
                              تمريض
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {nurseStaff?.totalWorkHours ?? 0}س
                            </span>
                          </div>
                          <div className="font-black text-slate-900 text-xs truncate">
                            {pair.nurseName}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {nurseStaff?.phone || 'بدون هاتف'}
                          </div>
                        </div>

                        {/* Anesthetist Column */}
                        <div className="p-2.5 bg-indigo-50/70 rounded-xl border border-indigo-100">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-1.5 py-0.2 rounded-md">
                              تخدير
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              {anesStaff?.totalWorkHours ?? 0}س
                            </span>
                          </div>
                          <div className="font-black text-slate-900 text-xs truncate">
                            {pair.anesthetistName}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {anesStaff?.phone || 'بدون هاتف'}
                          </div>
                        </div>
                      </div>

                      {/* Status Badges */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-lg border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>تيم إسناد طوارئ معتمد</span>
                        </span>

                        <span className="text-slate-500 font-medium text-[10px]">
                          عمل إضافي: <strong>{linkedSupportTeam?.extraWorkCount || 0}</strong> مرات
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Staff Confirmation Modal */}
      {staffToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl p-6 shadow-2xl max-w-sm w-full text-right border border-rose-100">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-3 mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-black text-slate-900 text-base text-center mb-2">
              تأكيد حذف الموظف
            </h3>
            <p className="text-xs text-slate-600 text-center mb-5 leading-relaxed">
              هل أنت متأكد من رغبتك في حذف <strong className="text-slate-900">"{staffToDelete.name}"</strong> من كادر القسم؟
              <br />
              <span className="text-[11px] text-slate-400 mt-1 block">
                سيتم تحديث التخزين المحلي (localStorage) وقاعدة البيانات تلقائياً.
              </span>
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStaffToDelete(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = staffToDelete;
                  if (!target) return;
                  setStaffToDelete(null);
                  if (editingId === target.id) {
                    setEditingId(null);
                    setName('');
                  }
                  await handleDeleteStaff(target.id);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition cursor-pointer"
              >
                نعم، احذف الاسم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
