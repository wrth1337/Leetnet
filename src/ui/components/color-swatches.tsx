import { groupColors, type GroupColor } from '@/domain/group-colors';
import { GroupTag } from '@/ui/components/group-chip';

// The choice of a group colour: native radio buttons, each next to a sample with the name of the colour.
// With `value` the choice is controlled, otherwise the form reads it under `name`.
export function ColorSwatches({ name, value, defaultValue, onChange }: {
  name: string;
  value?: GroupColor;
  defaultValue?: GroupColor;
  onChange?: (color: GroupColor) => void;
}) {
  return (
    <fieldset className="color-swatches">
      <legend>Farbe</legend>
      <div className="color-swatch-options">
        {groupColors.map((color) => (
          <label key={color.id}>
            <input type="radio" name={name} value={color.id}
              checked={value === undefined ? undefined : value === color.id}
              defaultChecked={value === undefined ? defaultValue === color.id : undefined}
              onChange={() => onChange?.(color.id)} />
            <GroupTag color={color.id}>{color.label}</GroupTag>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
