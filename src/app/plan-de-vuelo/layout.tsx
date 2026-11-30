import { BandaFoto } from "@/components/BandaFoto";

export default function Layout({ children }: LayoutProps<"/plan-de-vuelo">) {
  return (
    <>
      <div className="print:hidden">
        <BandaFoto foto="cessna" etiqueta="Plan de vuelo" posicion="center 50%" />
      </div>
      {children}
    </>
  );
}
