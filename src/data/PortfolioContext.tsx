import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEVELOPER_PROFILE,
  PROJECTS,
  SKILL_CATEGORIES,
  TIMELINE_EXPERIENCE,
} from './portfolioData';
import type { Project, SkillCategory, TimelineItem } from '../types';

type Profile = typeof DEVELOPER_PROFILE;

interface PortfolioData {
  profile: Profile;
  projects: Project[];
  skills: SkillCategory[];
  experience: TimelineItem[];
  resumeUrl: string;
}

const initialData: PortfolioData = {
  profile: DEVELOPER_PROFILE,
  projects: PROJECTS,
  skills: SKILL_CATEGORIES,
  experience: TIMELINE_EXPERIENCE,
  resumeUrl: DEVELOPER_PROFILE.cvPdfUrl,
};

const PortfolioContext = createContext<PortfolioData>(initialData);

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState(initialData);

  useEffect(() => {
    let active = true;
    fetch('/api/public')
      .then(async (response) => {
        if (!response.ok) throw new Error(`Portfolio data request failed (${response.status}).`);
        return (await response.json()) as Partial<PortfolioData>;
      })
      .then((result) => {
        if (!active) return;
        setData({
          profile: result.profile ? { ...DEVELOPER_PROFILE, ...result.profile } : DEVELOPER_PROFILE,
          projects: Array.isArray(result.projects) ? result.projects : PROJECTS,
          skills: Array.isArray(result.skills) ? result.skills : SKILL_CATEGORIES,
          experience: Array.isArray(result.experience) ? result.experience : TIMELINE_EXPERIENCE,
          resumeUrl: typeof result.resumeUrl === 'string' ? result.resumeUrl : DEVELOPER_PROFILE.cvPdfUrl,
        });
      })
      .catch((error: unknown) => {
        console.error('Unable to load current portfolio data; using the preserved bundled content.', error);
      });
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(() => data, [data]);
  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
}

export function usePortfolio(): PortfolioData {
  return useContext(PortfolioContext);
}
