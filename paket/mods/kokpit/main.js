// Tek mod, çok parça: düzen her bloğa props.parca verir. Modlar birbirinden kod
// alamadığı için bütün ekranlar bu klasörde yaşar.
import { View, div } from "gpui-kit";
import Gecici from "./ekranlar/gecici.js";

const PARCALAR = { menu: Gecici, genel: Gecici };

export default class Kokpit extends View {
  init(props, cx) {
    const Parca = PARCALAR[props?.parca ?? "genel"];
    this.parca = Parca ? new Parca(this, props ?? {}) : null;
    this.parca?.init?.(cx);
  }
  render(cx) { return this.parca ? this.parca.render(cx) : div().child("Bilinmeyen parça"); }
  async close(cx) { await this.parca?.close?.(cx); }
}
