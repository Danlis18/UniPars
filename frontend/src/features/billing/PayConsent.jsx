import { Link } from "react-router-dom";

// Один рядок згоди біля кнопок оплати — з посиланням на оферту
export function PayConsent({ className = "" }) {
  return (
    <p className={`text-xs text-muted ${className}`}>
      Оплачуючи, ви погоджуєтеся з умовами <Link to="/offer" target="_blank" className="text-primary hover:underline">публічної оферти</Link>.
    </p>
  );
}
