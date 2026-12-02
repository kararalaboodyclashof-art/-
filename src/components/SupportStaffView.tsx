import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { SupportTeam } from '../types';
import {
  ShieldAlert,
  UserPlus,
  Trash2,
  CheckCircle2,
  Clock,
  Calendar,
  AlertCircle,
  Copy,
  Check,
  Share2,
  Users,
  Sparkles,
  HeartHandshake,
} from 'lucide-react';

export const SupportStaffView: React.FC = () => {
  const {
    currentShift,
    database,
    supportTeams,
    addSupportTeam,
    toggleSupportUsage,
    deleteSupportTeam,
    staffPairs,
    syncSupportTeamsFromPairs,
    isReadOnlyMode,
  } = useApp();

  const [member1, setMember1] = useState('');
  const [member2, setMember2] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [teamToDelete, setTeamToDelete] = useState<SupportTeam | null>(null);

  // Quick helper to see if a team is marked as used in current shift
  const isTeamUsedInCurrentShift = (team: SupportTeam) => {
    if (!currentShift) return false;
    return team.usedInShifts?.includes(currentShift.id) || false;
  };

  // 2. إضافة تيم إسناد جديد (تقسيم يدوي: اثنين اثنين)
  const handleAddSupportTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member1.trim() || !member2.trim()) return;

    await addSupportTeam(member1.trim(), member2.trim());
    setMember1('');
    setMember2('');
  };

  // Total count of extra work sessions
  const totalExtraWork = supportTeams.reduce((sum, t) => sum + (t.extraWorkCount || 0), 0);
  const activeTeamsInShift = supportTeams.filter(isTeamUsedInCurrentShift).length;

  // Format WhatsApp summary (clean plain text without emojis or decorative symbols)
  const copySupportWhatsApp = () => {
    const lines: string[] = [];
    lines.push(`تقرير كادر الإسناد للطوارئ (العمل الإضافي)`);
    lines.push(`${database.settings.hospitalName} - ${database.settings.departmentName}`);
    if (currentShift) {
      lines.push(`الخفارة الحالية: رقم ${currentShift.number} (${currentShift.startDate})`);
    }
    lines.push('');

    if (supportTeams.length === 0) {
      lines.push('لا توجد تيمات إسناد مسجلة حاليا.');
    } else {
      lines.push(`قائمة تيمات الإسناد للشهر (${supportTeams.length}):`);
      supportTeams.forEach((team, idx) => {
        const isUsed = isTeamUsedInCurrentShift(team);
        lines.push(`${idx + 1}. ${team.names}`);
        lines.push(`الحالة بالخفارة الحالية: ${isUsed ? 'تم الاستعانة بهم' : 'في وضع الاستعداد'}`);
        lines.push(`مجموع مرات الاستدعاء: ${team.extraWorkCount} مرة عمل إضافي`);
        lines.push('');
      });
      lines.push(`إجمالي مرات استدعاء كادر الإسناد: ${totalExtraWork} مرة.`);
    }

    navigator.clipboard.writeText(lines.join('\n'));
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 3000);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner Card */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              <span>إدارة كادر الإسناد (الطوارئ)</span>
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
              {supportTeams.length} تيمات للشهر
            </span>
            {currentShift && (
              <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-800 text-xs font-bold">
                الخفارة الحالية: #{currentShift.number}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 font-medium">
            تسجيل وتنظيم ثنائيات الإسناد (اثنين اثنين) للطوارئ، مع تسجيل الاستعانة بهم في الخفارة واحتساب رصيد العمل الإضافي لتقارير العدالة.
          </p>
        </div>

        {/* Action Buttons: Sync Pairs & Copy WhatsApp Report */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {staffPairs.length > 0 && (
            <button
              type="button"
              onClick={syncSupportTeamsFromPairs}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pink-50 hover:bg-pink-100 text-pink-700 font-bold text-xs border border-pink-200 shadow-2xs transition cursor-pointer"
              title="مزامنة واعتماد كافة الثنائيات الثابتة كتيمات إسناد تلقائياً"
            >
              <HeartHandshake className="w-4 h-4 text-pink-600" />
              <span>مزامنة الثنائيات ({staffPairs.length})</span>
            </button>
          )}

          {supportTeams.length > 0 && (
            <button
              type="button"
              onClick={copySupportWhatsApp}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition cursor-pointer"
            >
              {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{isCopied ? 'تم نسخ التقرير!' : 'نسخ تقرير الإسناد للواتساب'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-slate-900 text-sm">تيمات الإسناد المسجلة</div>
              <div className="text-xs text-slate-500">تقسيم ثنائي للشهر (فرق)</div>
            </div>
          </div>
          <span className="text-sm font-black text-slate-900">{supportTeams.length} ثنائي</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-800 flex items-center justify-center font-bold">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-slate-900 text-sm">مستعان بهم بالخفارة الحالية</div>
              <div className="text-xs text-slate-500">طوارئ الخفارة #{currentShift?.number || 1}</div>
            </div>
          </div>
          <span className="text-sm font-black text-sky-700">{activeTeamsInShift} مستعان بهم</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-slate-900 text-sm">إجمالي مرات العمل الإضافي</div>
              <div className="text-xs text-slate-500">مسجلة في التقارير الشهرية</div>
            </div>
          </div>
          <span className="text-sm font-black text-emerald-700">{totalExtraWork} مرة</span>
        </div>
      </div>

      {/* نموذج إضافة تيم إسناد جديد (تقسيم يدوي: اثنين اثنين) */}
      {!isReadOnlyMode && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <h4 className="font-black text-slate-900 text-sm mb-3 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-sky-600" />
            <span>إضافة تيم إسناد جديد (يدوياً)</span>
          </h4>

          <form onSubmit={handleAddSupportTeam} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* عضو الإسناد الأول */}
              <div>
                <label className="block font-bold text-slate-700 text-xs mb-1">عضو الإسناد الأول *</label>
                <input
                  type="text"
                  placeholder="مثال: علي كريم (تمريض)"
                  value={member1}
                  onChange={(e) => setMember1(e.target.value)}
                  required
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden focus:bg-white transition"
                />
              </div>

              {/* عضو الإسناد الثاني */}
              <div>
                <label className="block font-bold text-slate-700 text-xs mb-1">عضو الإسناد الثاني *</label>
                <input
                  type="text"
                  placeholder="مثال: سيف حيدر (تخدير)"
                  value={member2}
                  onChange={(e) => setMember2(e.target.value)}
                  required
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs focus:ring-2 focus:ring-sky-500 focus:outline-hidden focus:bg-white transition"
                />
              </div>

              {/* زر الإضافة */}
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full bg-sky-600 hover:bg-sky-700 active:bg-sky-800 text-white font-bold py-2 px-4 rounded-xl text-xs transition shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>إضافة التيم للشهر</span>
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-400">
              💡 ملاحظة: يتم حفظ كادر الإسناد تلقائياً في التخزين المحلي (localStorage) وقاعدة البيانات لضمان عدم الحذف عند عمل Refresh.
            </p>
          </form>
        </div>
      )}

      {/* جدول عرض كادر الإسناد وخانة التفعيل في الخفارة */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
            <span>قائمة تيمات الإسناد (الخفارة الحالية)</span>
            {currentShift && (
              <span className="text-xs font-normal text-slate-500">
                — {currentShift.startDate}
              </span>
            )}
          </h3>
          <span className="text-xs text-slate-400 font-medium">
            حدد علامة الصح عند استدعاء الثنائي في حالة الطوارئ
          </span>
        </div>

        {supportTeams.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            لا توجد تيمات إسناد مسجلة للشهر حتى الآن. أضف ثنائياً جديداً من النموذج أعلاه للبدء.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="py-3 px-4">#</th>
                  <th className="py-3 px-4">تيم الإسناد (الثنائي)</th>
                  <th className="py-3 px-4 text-center">الاستعانة بهم في هذه الخفارة (طوارئ)</th>
                  <th className="py-3 px-4 text-center">مجموع مرات العمل الإضافي (التقارير)</th>
                  {!isReadOnlyMode && <th className="py-3 px-4 text-center">إجراءات</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {supportTeams.map((team, idx) => {
                  const isUsed = isTeamUsedInCurrentShift(team);
                  const isPairTeam = staffPairs.some(
                    (p) =>
                      (p.nurseName === team.member1 && p.anesthetistName === team.member2) ||
                      (p.nurseName === team.member2 && p.anesthetistName === team.member1) ||
                      (team.names.includes(p.nurseName) && team.names.includes(p.anesthetistName))
                  );

                  return (
                    <tr
                      key={team.id}
                      className={`transition ${
                        isUsed ? 'bg-amber-50/70 font-semibold' : 'hover:bg-slate-50/50'
                      }`}
                    >
                      <td className="py-3 px-4 text-slate-400 font-mono">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                          <span>{team.names}</span>
                          {isPairTeam && (
                            <span className="px-2 py-0.5 rounded-full bg-pink-100 text-pink-800 text-[10px] font-bold flex items-center gap-1 border border-pink-200">
                              <HeartHandshake className="w-3 h-3 text-pink-600" />
                              <span>ثنائي ثابت معتمد</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {team.notes || 'ثنائي إسناد مخصص للطوارئ والعمل الإضافي المشترك'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {/* علامة الصح لتسجيل الاستعانة بكادر الإسناد */}
                        <label className="inline-flex items-center gap-2 cursor-pointer bg-white px-3 py-1.5 rounded-xl border border-slate-200 shadow-2xs hover:border-amber-400 transition">
                          <input
                            type="checkbox"
                            checked={isUsed}
                            disabled={isReadOnlyMode}
                            onChange={() => toggleSupportUsage(team.id, currentShift?.id)}
                            className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500 cursor-pointer"
                          />
                          <span className={isUsed ? 'text-amber-800 font-bold' : 'text-slate-600'}>
                            {isUsed ? '✅ تم الاستعانة بهم' : 'لم يُستدعَ'}
                          </span>
                        </label>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 font-black text-xs border border-emerald-200">
                          {team.extraWorkCount} مرة
                        </span>
                      </td>
                      {!isReadOnlyMode && (
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setTeamToDelete(team)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                            title="حذف هذا التيم"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {teamToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl p-6 shadow-2xl max-w-sm w-full text-right border border-rose-100">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mb-3 mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="font-black text-slate-900 text-base text-center mb-2">
              تأكيد حذف تيم الإسناد
            </h3>
            <p className="text-xs text-slate-600 text-center mb-5 leading-relaxed">
              هل أنت متأكد من رغبتك في حذف تيم الإسناد <strong className="text-slate-900">"{teamToDelete.names}"</strong>؟
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTeamToDelete(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = teamToDelete;
                  setTeamToDelete(null);
                  await deleteSupportTeam(target.id);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-sm transition cursor-pointer"
              >
                نعم، احذف التيم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
