// 替身：E神的卡面组件用的是 Next.js 的 <Image>（next/image）。我们没有 Next.js，换成普通的 <img>。
// vite.config.ts 和 tsconfig.json 里把 "next/image" 指到这个文件。
import type { ImgHTMLAttributes } from "react";

type Props = ImgHTMLAttributes<HTMLImageElement> & {
    src: string;
    alt: string;
    /** Next.js 才有的几个参数，这里用不上 */
    priority?: boolean;
    quality?: number;
    fill?: boolean;
    placeholder?: string;
    unoptimized?: boolean;
};

export default function Image({ priority, quality, fill, placeholder, unoptimized, ...rest }: Props) {
    return <img loading={priority ? "eager" : "lazy"} decoding="async" {...rest} />;
}
