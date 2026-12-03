// `::carousel`, `:::slide`, and `::gallery` for `@comark/svelte`. Pass `components` to it; the parse plugin comes from `comark-carousel`.
import Carousel from "./Carousel.svelte";
import Gallery from "./Gallery.svelte";
import Slide from "./Slide.svelte";

export { default } from "comark-carousel";
export { Carousel, Gallery, Slide };
export const components = { Carousel, Gallery, Slide };
