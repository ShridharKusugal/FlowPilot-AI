import React from 'react';
import { GitBranch } from 'lucide-react';

const HERO_IMAGE = '/src/assets/images/technova_office_architecture_1797708436626.jpg';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F3F5F8] text-[#202B3A]">
      {/* Left Deep Navy Architectural Panel */}
      <div className="hidden lg:flex lg:col-span-5 xl:col-span-6 bg-[#111C2D] border-r border-[#1F314A] flex-col justify-between p-12 gap-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-md bg-[#344B68] border border-[#526780] flex items-center justify-center shrink-0">
            <GitBranch className="w-5 h-5 text-[#FFFFFF]" />
          </div>
          <div>
            <span className="block text-[17px] font-bold tracking-[-0.01em] text-[#FFFFFF] leading-tight">
              FlowPilot AI
            </span>
            <span className="block text-[13px] text-[#C5D0DF] leading-tight mt-0.5">
              TechNova Solutions
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-[#243652] overflow-hidden bg-[#17263C] max-h-[280px]">
          <img
            src={HERO_IMAGE}
            alt="Modern enterprise operations workspace"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="max-w-lg">
          <h1 className="text-[32px] font-bold tracking-[-0.02em] text-[#FFFFFF] leading-[1.2] [text-wrap:balance]">
            From business intent to intelligent execution.
          </h1>
          <p className="text-[15px] text-[#CBD5E1] mt-4 leading-relaxed">
            Turn everyday operational requests into policy-compliant, multi-department workflows with clear human approvals and complete audit visibility.
          </p>

          <div className="mt-9 pt-6 border-t border-[#243652] grid grid-cols-3 gap-6 text-[13px]">
            <div>
              <p className="font-semibold text-[#FFFFFF]">Role-Gated</p>
              <p className="text-[#B4C0D0] mt-0.5">6 enterprise roles</p>
            </div>
            <div>
              <p className="font-semibold text-[#FFFFFF]">Policy Checks</p>
              <p className="text-[#B4C0D0] mt-0.5">RAG & rule engine</p>
            </div>
            <div>
              <p className="font-semibold text-[#FFFFFF]">Audit Trail</p>
              <p className="text-[#B4C0D0] mt-0.5">Traceable execution</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Light Enterprise Form Panel */}
      <div className="lg:col-span-7 xl:col-span-6 flex items-center justify-center p-6 sm:p-10 bg-[#F3F5F8] overflow-y-auto">
        <div className="w-full max-w-[460px] rounded-lg border border-[#DCE2E9] bg-[#FFFFFF] p-6 sm:p-8 shadow-sm">
          <div className="flex lg:hidden items-center gap-2.5 mb-8">
            <div className="w-8 h-8 rounded-md bg-[#17263C] flex items-center justify-center">
              <GitBranch className="w-4 h-4 text-[#FFFFFF]" />
            </div>
            <span className="text-[16px] font-bold tracking-[-0.01em] text-[#17263C]">
              FlowPilot AI
            </span>
          </div>

          <h2 className="text-[28px] font-bold tracking-[-0.02em] text-[#17263C] leading-tight">
            {title}
          </h2>
          <p className="text-[15px] text-[#596779] mt-2 leading-relaxed">
            {subtitle}
          </p>

          <div className="mt-7">{children}</div>
        </div>
      </div>
    </div>
  );
}
