import { div } from "gpui-kit";
import { theme } from "herdr";
import { selam } from "../ortak/gecici.js";
export default class Gecici {
  constructor(view, props) { this.view = view; this.props = props; }
  init(cx) {}
  render(cx) { return div().size_full().p(24).text_color(theme().foreground).child(selam(this.props.parca)); }
}
