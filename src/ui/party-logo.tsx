'use client';

// The logo of the party for the sidebar, which appears on nearly every page. The root layout reads the version once.
import { createContext, useContext, type ReactNode } from 'react';

// null: no logo, the first letter of the name stands in.
const PartyLogo = createContext<number | null>(null);

export const PartyLogoProvider = ({ version, children }: { version: number | null; children: ReactNode }) =>
  <PartyLogo value={version}>{children}</PartyLogo>;

export const usePartyLogoVersion = () => useContext(PartyLogo);
