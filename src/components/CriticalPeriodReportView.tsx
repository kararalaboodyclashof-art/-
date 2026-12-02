import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { calculateCriticalMinutesOverlap, getCriticalRotationQueue, resolveShiftPairsWithLeaves } from '../utils/fairnessEngine';
import { formatTime12h } from '../utils/timeUtils';
import { TimePicker12h } from './TimePicker12h';
import {
  Moon,
  AlertTriangle,
  CheckCircle2,
  Calculator,
  HeartHandshake,
  Users,
  RotateCw,
} from 'lucide-react';

export const CriticalPeriodReportView: React.FC = () => {
  const { database, currentShift } = useApp();

  // Test calculator for minutes overlap with 4:00ص - 6:00ص
  const [calcStart, setCalcStart] = useState('3:30ص');
  const [calcEnd, setCalcEnd] = useState('5:30ص');
  const [calcOverlapMins, setCalcOverlapMins] = useState(
    calculateCriticalMinutesOverlap('3:30ص', '5:30ص')
  );

  const handleRecalc = () => {
    setCalcOverlapMins(calculateCriticalMinutesOverlap(calcStart, calcEnd));
  };

  // Rotation queue for pairs
  const rotationQueue = getCriticalRotationQueue(
    database.staff,
    database.shifts,
    currentShift?.id
  );

  // Resolved pairs and leaves status
  const currentPairResolution = currentShift
    ? resolveShiftPairsWithLeaves(database.staff, currentShift)
    : null;

  // Rank staff by cumulative critical hours
  const sortedStaff = [...database.staff].sort(
    (a, b) => b.totalCriticalHours - a.totalCriticalHours
  );

  const nurses = sortedStaff.filter((s) => s.role === 'nurse');
  const anesthetists = sortedStaff.filter((s) => s.role === 'anesthetist');

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-purple-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="p-2 rounded-xl bg-purple-500/20 text-purple-300">
                <Moon className="w-5 h-5" />
              </span>
              <h2 className="text-xl font-black">
                تقرير وضوابط الفترة الحرجة الوحيدة (4:00ص — 6:00ص)
              </h2>
            </div>
            <p className="text-xs text-purple-200/80 max-w-2xl leading-relaxed">
              وفق الضوابط المعتمدة: تم إلغاء كافة الفترات الحرجة السابقة واعتماد <strong>فترة حرجة واحدة فقط</strong> (من 4:00 صباحاً إلى 6:00 صباحاً).
              الثنائي الذي تكون ساعات عمله ساعتان فقط في الخفارة يُلزم حصرياً بهذه الفترة لتغطية التوازن، مع تدوير الدور أوتوماتيكياً في كل خفارة لضمان العدالة التامة.
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3 border border-white/10 text-center shrink-0">
            <span className="text-[11px] font-bold text-purple-200 block">إجمالي الساعات الحرجة بالخفارة</span>
            <span className="text-2xl font-black text-white">2.0 ساعة فقط</span>
            <span className="text-[10px] text-purple-300 block">من 4:00ص إلى 6:00ص</span>
          </div>
        </div>
      </div>

      {/* Pairs Critical Rotation System Card */}
      <div className="bg-white p-5 rounded-2xl border border-purple-200 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-purple-100 text-purple-800">
              <RotateCw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-sm">
                نظام الدوران العادل للفترة الحرجة بين الثنائيات (5 أزواج = 10 موظفين)
              </h3>
              <p className="text-xs text-slate-500">
                4 ثنائيات تعمل 4 ساعات (فترتان غير متتاليتين)، وثنائي واحد يعمل ساعتين فقط ويُلزم بالفترة الحرجة بالتناوب.
              </p>
            </div>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
            تدوير تلقائي في كل خفارة
          </span>
        </div>

        {rotationQueue.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {rotationQueue.map((item, idx) => (
              <div
                key={item.pairId}
                className={`p-3.5 rounded-xl border transition-all ${
                  item.isCurrentShiftCritical
                    ? 'bg-purple-50/80 border-purple-300 ring-2 ring-purple-400/40 shadow-xs'
                    : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <HeartHandshake className="w-3.5 h-3.5 text-pink-600" />
                    <span>{item.alias}</span>
                  </span>
                  {item.isCurrentShiftCritical ? (
                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-purple-600 text-white animate-pulse">
                      المكلف بالحرجة حالياً
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-200 text-slate-700">
                      الدور: {idx + 1}
                    </span>
                  )}
                </div>

                <div className="text-[11px] text-slate-600 space-y-1 mb-2">
                  <p>🩺 التمريض: <strong className="text-slate-800">{item.nurseName}</strong></p>
                  <p>💉 التخدير: <strong className="text-slate-800">{item.anesName}</strong></p>
                </div>

                <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">
                    عدد مرات التكليف: <strong className="text-purple-700">{item.timesAssignedCritical}</strong>
                  </span>
                  <span className="font-bold text-[10px] text-slate-600">
                    {item.statusText}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-6 text-slate-400 text-xs">
            لم يتم ربط ثنائيات ثابتة بعد. انتقل إلى شاشة "إدارة الكادر" لربط الممرضين مع مساعدي التخدير.
          </div>
        )}

        {/* Temporary pairs notice if any leaves occurred */}
        {currentPairResolution && currentPairResolution.temporaryPairs.length > 0 && (
          <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-medium flex items-start gap-2">
            <Users className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block text-amber-950 font-bold mb-0.5">
                تيم مؤقت نشط لتعويض إجازة الزملاء ({currentPairResolution.temporaryPairs.length}):
              </strong>
              {currentPairResolution.temporaryPairs.map((tp) => (
                <span key={tp.pairId} className="inline-block mr-2 text-[11px]">
                  • {tp.alias} (يشارك بنظام الـ 4 ساعات أو تدوير الفترة الحرجة لضمان التغطية الكاملة).
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Sole Critical Window Highlight Card */}
      <div className="bg-white p-5 rounded-2xl border border-purple-200 shadow-xs">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center font-black">
              8
            </div>
            <div>
              <div className="flex items-center gap-2 mb-0.5">
                <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-purple-100 text-purple-800">
                  الفترة الثامنة بالجدول
                </span>
                <span className="text-xs font-black text-purple-700">2.0 ساعة حرجة</span>
              </div>
              <h4 className="font-black text-slate-900 text-sm">من 4:00ص إلى 6:00ص (الفترة الحرجة الوحيدة)</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                أصعب ساعتين في الخفارة. الثنائي المكلف بها يعمل ساعتين فقط في الخفارة بدلاً من 4 ساعات، وتُحتسب بالكامل كرصيد حرج.
              </p>
            </div>
          </div>

          <div className="text-left shrink-0">
            <span className="text-[11px] font-bold text-slate-400 block">الفترات السابقة الملغاة</span>
            <span className="text-xs font-semibold text-slate-600 block line-through">2:00ص - 4:00ص (أصبحت عادية)</span>
            <span className="text-xs font-semibold text-slate-600 block line-through">6:00ص - 7:00ص (أصبحت عادية)</span>
          </div>
        </div>
      </div>

      {/* Critical Hours Balance & Priority Table */}
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="p-5 border-b border-slate-100">
          <h3 className="font-black text-slate-900 text-base">
            سجل ساعات الفترة الحرجة التراكمي وتحديد أولويات التكليف القادم
          </h3>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            الموظف ذو الساعات الحرجة الأعلى يحصل على أولوية أقل (إعفاء مستحق) في الخفارة التالية لصالح زملائه الأقل تكليفاً.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">اسم الموظف</th>
                <th className="py-3 px-4">الدور</th>
                <th className="py-3 px-4">التأهيل</th>
                <th className="py-3 px-4">إجمالي الساعات الحرجة التراكمية</th>
                <th className="py-3 px-4">تكليف حرج متتالٍ؟</th>
                <th className="py-3 px-4">أولوية التكليف في الخفارة التالية</th>
                <th className="py-3 px-4">الفارق عن المتوسط</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {sortedStaff.map((staff) => {
                // Determine average critical hours in group
                const group = staff.role === 'nurse' ? nurses : anesthetists;
                const totalGroupCrit = group.reduce((sum, s) => sum + s.totalCriticalHours, 0);
                const avgCrit = group.length > 0 ? totalGroupCrit / group.length : 0;
                const diffFromAvg = staff.totalCriticalHours - avgCrit;

                // Priority rule
                let priorityLabel = 'أولوية متوازنة';
                let priorityClass = 'bg-slate-100 text-slate-700';

                if (staff.consecutiveShiftsWithCritical > 0) {
                  priorityLabel = 'معفى (كُلّف في الخفارة السابقة)';
                  priorityClass = 'bg-rose-100 text-rose-800 font-bold';
                } else if (staff.totalCriticalHours > avgCrit + 1.5) {
                  priorityLabel = 'أولوية أقل (تخفيف مستحق)';
                  priorityClass = 'bg-amber-100 text-amber-800 font-bold';
                } else if (staff.totalCriticalHours < avgCrit - 1.5) {
                  priorityLabel = 'أولوية عالية للتكليف القادم';
                  priorityClass = 'bg-purple-100 text-purple-800 font-bold';
                }

                return (
                  <tr key={staff.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 font-bold text-slate-900">{staff.name}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          staff.role === 'nurse' ? 'bg-sky-50 text-sky-800' : 'bg-indigo-50 text-indigo-800'
                        }`}
                      >
                        {staff.role === 'nurse' ? 'ممرض' : 'مساعد تخدير'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {staff.qualification === 'specialist' ? 'أخصائي' : staff.qualification === 'senior' ? 'أقدم' : 'معتمد'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-black text-purple-700 text-sm">
                        {staff.totalCriticalHours} ساعات
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {staff.consecutiveShiftsWithCritical > 0 ? (
                        <span className="text-rose-600 font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          نعم ({staff.consecutiveShiftsWithCritical} خفارة)
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          لا (مناوب متوازن)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2.5 py-1 rounded-lg text-xs ${priorityClass}`}>
                        {priorityLabel}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          diffFromAvg > 0 ? 'text-amber-600' : diffFromAvg < 0 ? 'text-purple-600' : 'text-slate-500'
                        }`}
                      >
                        {diffFromAvg > 0 ? `+${diffFromAvg.toFixed(1)}س` : `${diffFromAvg.toFixed(1)}س`}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Overlap Minutes Calculator */}
      <div className="bg-slate-900 text-white rounded-2xl p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-3">
          <Calculator className="w-5 h-5 text-sky-400" />
          <h3 className="font-black text-sm">
            حاسبة دقائق التداخل الحرجة (للخروج الطارئ والتغطيات المؤقتة)
          </h3>
        </div>
        <p className="text-xs text-slate-300 mb-4 leading-relaxed">
          وفق الشرط: "إذا تداخلت مناوبة مع الفترة الحرجة، فاحسب مدة التداخل الفعلية بالدقائق، وليس مدة المناوبة كاملة."
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block text-slate-400 font-bold mb-1">وقت البدء (نظام 12 ساعة ص / م):</label>
            <TimePicker12h
              dark
              value={calcStart}
              onChange={(val) => setCalcStart(val)}
            />
          </div>

          <div>
            <label className="block text-slate-400 font-bold mb-1">وقت الانتهاء (نظام 12 ساعة ص / م):</label>
            <TimePicker12h
              dark
              value={calcEnd}
              onChange={(val) => setCalcEnd(val)}
            />
          </div>

          <div className="flex items-end">
            <button
              onClick={handleRecalc}
              className="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-2 rounded-xl text-xs transition cursor-pointer"
            >
              احسب دقائق التداخل
            </button>
          </div>
        </div>

        <div className="mt-4 p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between text-xs">
          <span className="text-slate-300">
            تداخل الفترة ({formatTime12h(calcStart)} إلى {formatTime12h(calcEnd)}) مع النافذة الحرجة المعتمدة (4:00ص - 6:00ص):
          </span>
          <span className="text-base font-black text-emerald-400">
            {calcOverlapMins} دقيقة حرجة ({(calcOverlapMins / 60).toFixed(2)} ساعة)
          </span>
        </div>
      </div>
    </div>
  );
};
