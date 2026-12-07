// Contexto con el estado y las acciones de App que usan las pantallas.
import { createContext, useContext } from "react";

export const AppContext = createContext(null);

export function useApp() {
  return useContext(AppContext);
}
