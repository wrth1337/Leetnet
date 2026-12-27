'use client';

import { useState } from 'react';
import { Select } from '@/ui/components/select';

export function TimeZoneField({ label, help, current, choices }: {
  label: string;
  help: string;
  current: string;
  choices: readonly string[];
}) {
  const [value, setValue] = useState(current);
  return <Select id="time-zone-select" name="timeZone" label={label} help={help} value={value} onChange={setValue}
    options={choices.map((zone) => ({ value: zone, label: zone }))} />;
}
