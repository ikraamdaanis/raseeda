import { useRef, useState } from "react";
import {
  OTHER_PAYMENT_METHOD,
  PAYMENT_METHOD_SUGGESTIONS
} from "~/consts/payment-methods";
import { usePaymentDetailsSlice } from "~/stores/invoice-selectors";
import type { InvoicePaymentMethod } from "~/types";

// The other ways to pay, and adding, changing, moving and removing them, for
// the page and the phone's form alike.
export function usePaymentMethods() {
  const { paymentDetails, setPaymentDetails } = usePaymentDetailsSlice();
  // The way to pay just added, whose name takes focus once its row mounts.
  const addedIdRef = useRef<string | null>(null);

  function setMethods(
    update: (methods: InvoicePaymentMethod[]) => InvoicePaymentMethod[]
  ) {
    setPaymentDetails(prev => {
      const methods = update(prev.methods);

      return methods === prev.methods ? prev : { ...prev, methods };
    });
  }

  function addMethod() {
    const id = crypto.randomUUID();

    addedIdRef.current = id;
    setMethods(methods => [...methods, { id, name: "", detail: "" }]);
  }

  function updateMethod(id: string, changes: Partial<InvoicePaymentMethod>) {
    setMethods(methods =>
      methods.map(method =>
        method.id === id ? { ...method, ...changes } : method
      )
    );
  }

  function moveMethod(id: string, offset: number) {
    setMethods(methods => {
      const index = methods.findIndex(method => method.id === id);
      const target = index + offset;

      if (index === -1 || target < 0 || target >= methods.length) {
        return methods;
      }

      const next = [...methods];
      const [moved] = next.splice(index, 1);

      next.splice(target, 0, moved);

      return next;
    });
  }

  function removeMethod(id: string) {
    setMethods(methods => methods.filter(method => method.id !== id));
  }

  // Given to each row's name as its ref.
  function focusIfAdded(id: string, element: HTMLElement | null) {
    if (!element || addedIdRef.current !== id) return;

    addedIdRef.current = null;
    element.focus();
  }

  return {
    methods: paymentDetails.methods,
    addMethod,
    updateMethod,
    moveMethod,
    removeMethod,
    focusIfAdded
  };
}

// A way to pay's name, picked from the suggestions or typed after "Other…",
// until the field loses focus.
export function usePaymentMethodName(
  name: string,
  onChange: (name: string) => void
) {
  const [isTyping, setIsTyping] = useState(false);
  const isSuggested = PAYMENT_METHOD_SUGGESTIONS.includes(name);

  function choose(value: string) {
    if (value !== OTHER_PAYMENT_METHOD) {
      onChange(value);

      return;
    }

    // A custom name stays to be edited; a suggested one is cleared for typing.
    if (isSuggested) onChange("");
    setIsTyping(true);
  }

  return {
    isSuggested,
    isTyping,
    choose,
    stopTyping: () => setIsTyping(false)
  };
}
