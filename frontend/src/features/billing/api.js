import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api.js";
import { useToast } from "../../components/ui.jsx";

export function useBilling() {
  return useQuery({ queryKey: ["billing"], queryFn: () => api("/billing"), staleTime: 15_000 });
}

// Перехід на оплату: тестова сторінка — всередині сайту, monobank — на сторінку банку
export function useCheckout() {
  const nav = useNavigate();
  const toast = useToast();
  return async (kind, quantity = 1) => {
    try {
      const p = await api("/billing/checkout", { method: "POST", body: { kind, quantity } });
      if (p.page_url.startsWith("/")) nav(p.page_url);
      else window.location.assign(p.page_url);
    } catch (e) {
      toast(e.message, "error");
    }
  };
}
