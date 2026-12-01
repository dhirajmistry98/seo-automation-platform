"use client";

import { Combobox } from "@base-ui/react/combobox";
import { ChevronDown, Search } from "lucide-react";
import { countryFlag, type CountryOption } from "@/lib/seo/countries";

type Props = { countries: CountryOption[]; value: string; onChange: (countryCode: string) => void; disabled?: boolean; placeholder: string };

/** Country dropdown with flags and a search box. */
export function CountryPicker({ countries, value, onChange, disabled, placeholder }: Props) {
  const selected = countries.find((item) => item.countryCode === value) ?? null;
  return <Combobox.Root items={countries} value={selected} onValueChange={(next) => { if (next) onChange(next.countryCode); }} itemToStringLabel={(item: CountryOption) => item.name} disabled={disabled}>
    <Combobox.Trigger className="country-picker-trigger" aria-label={`Country: ${selected?.name ?? placeholder}`}>
      <span>{selected ? <><span aria-hidden="true">{countryFlag(selected.countryCode)}</span> {selected.name}</> : placeholder}</span>
      <ChevronDown size={13} aria-hidden="true" />
    </Combobox.Trigger>
    <Combobox.Portal>
      <Combobox.Positioner className="country-picker-positioner" align="start" sideOffset={4}>
        <Combobox.Popup className="country-picker-popup">
          <div className="country-picker-search"><Search size={14} aria-hidden="true" /><Combobox.Input placeholder="Search by country" aria-label="Search by country" /></div>
          <Combobox.Empty><p className="country-picker-empty">No country found.</p></Combobox.Empty>
          <Combobox.List className="country-picker-list">
            {(item: CountryOption) => <Combobox.Item key={item.countryCode} value={item} className="country-picker-item"><span aria-hidden="true">{countryFlag(item.countryCode)}</span>{item.name}</Combobox.Item>}
          </Combobox.List>
        </Combobox.Popup>
      </Combobox.Positioner>
    </Combobox.Portal>
  </Combobox.Root>;
}
