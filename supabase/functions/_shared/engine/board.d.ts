export declare const SIDES = 4;
export declare const SIDE_LEN = 15;
export declare const TRACK_LEN: number;
export declare const SAFE_LEN = 5;
export declare const PAWNS_PER_PLAYER = 4;
/** Casa base do lado k (0..3). */
export declare function base(side: number): number;
/** Casa onde o peão aparece ao sair do Start (cartas 1/2). */
export declare function startExit(side: number): number;
/** Casa de entrada da zona segura da cor. */
export declare function safeEntrance(side: number): number;
export interface SlideInfo {
    ownerSide: number;
    start: number;
    end: number;
    path: number[];
}
/** Escorregador curto do lado k: base+1 .. base+4 (ponta inicial = base+1). */
export declare function shortSlide(side: number): SlideInfo;
/** Escorregador longo do lado k: base+9 .. base+13 (ponta inicial = base+9). */
export declare function longSlide(side: number): SlideInfo;
export declare function allSlides(): SlideInfo[];
/** Se `pos` é a ponta inicial de um escorregador, devolve-o; senão null. */
export declare function slideAtTip(pos: number): SlideInfo | null;
//# sourceMappingURL=board.d.ts.map