// 关于（#/about）：这个网站是什么、东西从哪来（和 README 的"出处"一样，总览 4.9 节）。
import { Shell } from "../../app/Shell";
import "./about.css";

export function AboutPage() {
    return (
        <Shell>
            <article className="lp-panel about">
                <h1>关于这个网站</h1>
                <p>
                    这是玩家自己做的《方舟动物园》（Ark Nova）网页版，用来和朋友在线打。<strong>非官方、非商业</strong>，和出版商没有关系。{"喜欢这个游戏，请支持实体版。"}
                </p>

                <h2>东西从哪来</h2>
                <dl className="about-credits">
                    <dt>游戏</dt>
                    <dd>
                        《Ark Nova》《Ark Nova: Marine Worlds》的规则、卡牌内容和美术：设计 Mathias Wigge，出版{" "}
                        <a href="https://www.feuerland-spiele.de/spiele/arche-nova/" target="_blank" rel="noreferrer">Feuerland Spiele</a> /{" "}
                        <a href="https://capstone-games.com/board-games/ark-nova/" target="_blank" rel="noreferrer">Capstone Games</a>。版权归他们所有。
                    </dd>

                    <dt>卡面、数据、中文文案、贴图</dt>
                    <dd>
                        来自 Ender-Wiggin2019（E神）的查卡站{" "}
                        <a href="https://github.com/Ender-Wiggin2019/Next-Ark-Nova-Cards" target="_blank" rel="noreferrer">Next-Ark-Nova-Cards</a>（
                        <a href="https://ark-nova.ender-wiggin.com/" target="_blank" rel="noreferrer">ark-nova.ender-wiggin.com</a>）。{"E神的查卡站是 "}
                        <a href="https://github.com/ssimeonoff/ssimeonoff.github.io" target="_blank" rel="noreferrer">ssimeonoff.github.io</a>{" "}
                        查卡页的重写。
                    </dd>

                    <dt>规则文本参考</dt>
                    <dd>
                        RulesPal 的 <a href="https://www.rulespal.com/ark-nova/rulebook" target="_blank" rel="noreferrer">基础版规则</a>、
                        <a href="https://www.rulespal.com/ark-nova-marine-worlds/rulebook" target="_blank" rel="noreferrer">海洋世界规则</a>。
                    </dd>

                    <dt>房间、存档、账户</dt>
                    <dd>照我们自己的《大创造时代》网页版搭的。</dd>
                </dl>

                <h2>现在做到哪了</h2>
                <p>
                    规则引擎管得住基础版的流程：行动、建造、协会、休息、终局计分。动物能力、赞助商效果大多还要手动结算（桌上的“工具箱”）。{"电脑现在是随机走的，只用来陪练、凑人数。"}
                </p>

                <h2>出版商或作者要求撤下</h2>
                <p>会马上撤下，并从代码仓库里清掉相关的东西。</p>
            </article>
        </Shell>
    );
}
