import { Search } from "lucide-react";
export function SearchBox({ value, onChange, placeholder, label, className = "" }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; className?: string }) {
  return <div className={`relative ${className}`}><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="input pl-9" /></div>;
}
export const SEVERITY_OPTIONS = [{ value: "", label: "All severities" }, { value: "CRITICAL", label: "Critical" }, { value: "HIGH", label: "High" }, { value: "MEDIUM", label: "Medium" }, { value: "LOW", label: "Low" }];
