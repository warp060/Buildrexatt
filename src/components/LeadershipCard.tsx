import React from 'react';
import { Briefcase, Code2, Layers, Sparkles } from 'lucide-react';

interface Leader {
  name: string;
  roleTitle: string;
  company: string;
  icon: React.ComponentType<{ className?: string }>;
  subtitle: string;
}

const LEADERS: Leader[] = [
  {
    name: 'G Mohammed Ehsaan',
    roleTitle: 'CEO',
    company: 'CALVROK',
    icon: Briefcase,
    subtitle: 'Chief Executive Officer',
  },
  {
    name: 'Maleeha Affaf',
    roleTitle: 'CTO',
    company: 'CALVROK',
    icon: Code2,
    subtitle: 'Chief Technology Officer',
  },
  {
    name: 'Akramullah I',
    roleTitle: 'COO',
    company: 'CALVROK',
    icon: Layers,
    subtitle: 'Chief Operating Officer',
  },
];

export const LeadershipCard: React.FC = () => {
  return (
    <section
      aria-label="CALVROK Leadership Roles"
      className="relative overflow-hidden rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#0A0D14] via-[#0F131C] to-[#080A0F] p-5 sm:p-6 text-white shadow-lg"
    >
      {/* Subtle gold ambient highlights inspired by the official announcement */}
      <div className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-amber-400/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-amber-300/10 blur-3xl" />

      <div className="relative z-10 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-300/90">
              <Sparkles className="w-3 h-3 text-amber-300" />
              <span>Official Announcement</span>
            </div>
            <h2 className="mt-1 text-lg sm:text-xl font-black tracking-tight text-white">
              Leadership <span className="text-amber-300">Roles</span>
            </h2>
            <p className="text-xs text-slate-300/90 mt-0.5">
              Leadership team guiding CALVROK — together, we build the next chapter.
            </p>
          </div>
          <span className="self-start sm:self-center rounded-full border border-amber-300/35 bg-amber-400/10 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.18em] text-amber-200">
            BUILDREX
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          {LEADERS.map((leader) => {
            const Icon = leader.icon;
            return (
              <div
                key={leader.name}
                className="group relative overflow-hidden rounded-xl border border-amber-300/25 bg-white/[0.03] px-4 py-4 text-center backdrop-blur-xs transition-all hover:border-amber-300/50 hover:bg-white/[0.06]"
              >
                <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl border border-amber-300/40 bg-amber-400/10 text-amber-300 transition-transform group-hover:scale-105">
                  <Icon className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-white leading-snug">{leader.name}</p>
                <div className="mx-auto my-2 h-px w-8 bg-amber-300/50" />
                <p className="text-lg font-black tracking-wide text-amber-300 leading-none">
                  {leader.roleTitle}
                </p>
                <p className="mt-1 text-[11px] font-medium text-slate-300">
                  of {leader.company}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-400">{leader.subtitle}</p>
                {/* Gold corner accent */}
                <span className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 rounded-tl-md bg-gradient-to-tl from-amber-400/80 to-amber-200/30" />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
