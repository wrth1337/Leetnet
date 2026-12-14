import type { ComponentProps } from 'react';
import { FormField } from '@/ui/components/form';
import { SearchIcon } from '@/ui/icons';

// The search of a list column: the magnifier sits inside the field, and the label doubles as its placeholder.
export function SearchField(props: Omit<ComponentProps<typeof FormField>, 'type' | 'hideLabel' | 'placeholder'>) {
  return (
    <div className="search-field">
      <SearchIcon />
      <FormField {...props} type="search" hideLabel placeholder={props.label} autoComplete="off"
        data-search-shortcut aria-keyshortcuts="/" />
    </div>
  );
}
