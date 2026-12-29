// Without a logo a program never really launched, unless it is still on its way.
export function calendarOf(programs) {
  return programs
    .filter((program) => program.startDate && (program.logoUrl || program.status === "upcoming"))
    .map((program) => ({
      name: program.name,
      status: program.status,
      start: day(program.startDate),
      end: day(program.endDate),
      // A program gets its page here once it starts.
      address: program.status === "upcoming" ? website(program.url) : `/programs/${program.slug}`,
    }));
}

// Ended programs. The ones without a logo have no page here, so only their name and dates are listed.
export function archiveOf(programs) {
  const ended = programs
    .filter((program) => program.status === "ended" && program.startDate && program.endDate)
    .sort((a, b) => b.endDate.localeCompare(a.endDate) || a.name.localeCompare(b.name));
  return {
    programs: ended.filter((program) => program.logoUrl),
    plain: ended
      .filter((program) => !program.logoUrl)
      .map((program) => ({ ...archiveFacts(program), name: program.name, address: website(program.url) })),
  };
}

// Running programs with an end date, the first to end coming first.
export function endingSoon(programs) {
  return programs
    .filter((program) => program.status === "ongoing" && program.logoUrl && program.endDate)
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.name.localeCompare(b.name));
}

export function startingSoon(programs) {
  return programs
    .filter((program) => program.status === "upcoming" && program.startDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name))
    .map((program) => ({
      name: program.name,
      description: program.description || "",
      start: day(program.startDate),
      address: website(program.url),
    }));
}

export function archiveFacts(program) {
  return {
    description: program.description || "",
    start: day(program.startDate),
    end: day(program.endDate),
    types: program.projectTypes || [],
  };
}

function day(date) {
  return date?.slice(0, 10) || "";
}

function website(address) {
  return /^https?:\/\//i.test(address || "") ? address : "";
}
