import { BandaFoto } from "@/components/BandaFoto";

export default function Layout({ children }: LayoutProps<"/plan-de-vuelo">) {
  return (
    <>
      <div className="print:hidden">
        <BandaFoto foto="cartaSeccional" etiqueta="Plan de vuelo" posicion="30% 30%" />
      </div>
      {children}
    </>
  );
}
