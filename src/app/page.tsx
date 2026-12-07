import { event } from "@/lib/event";
import { Registration } from "@/components/registration";
export default function Page() { return <>
<header><a href="#top">{event.name}</a><nav><a href="#agenda">Программа</a><a href="#registration">Регистрация</a></nav></header>
<main id="top"><section className="hero"><p className="eyebrow">УЧАСТИЕ ПО ПОДТВЕРЖДЕНИЮ</p><h1>{event.name}</h1><p>{event.description}</p><p><time dateTime={event.startsAt}>{event.dateLabel} · {event.time}</time> · {event.city}</p><p>{event.venue}<br/>{event.address}</p><a className="button" href="#registration">Подать заявку ↗</a></section>
<section id="agenda"><h2>Программа</h2>{event.agenda.map(([time,title,description])=><article key={time}><strong>{time} — {title}</strong><p>{description}</p></article>)}</section>
<section id="registration"><h2>Присоединиться к встрече</h2><p>Заполните заявку. После подтверждения организатором вы получите приглашение на email.</p><Registration/></section></main><footer>{event.organizer}</footer></> }
