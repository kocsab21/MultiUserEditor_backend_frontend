export function getChange(oldText: string, newText: string) {
    const maxPrefix = Math.min(oldText.length, newText.length);
    let prefix = 0;
    while (prefix < maxPrefix && oldText[prefix] === newText[prefix]) {
        prefix++;
    }

    const maxSuffix = maxPrefix - prefix;
    let suffix = 0;
    while (
        suffix < maxSuffix &&
        oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]
        ) {
        suffix++;
    }

    return {prefix, suffix};
}

export function transformIndex(oldText: string, newText: string, index: number): number {
    const {prefix, suffix} = getChange(oldText, newText);

    if (index <= prefix) {
        return index;
    }
    if (index >= oldText.length - suffix) {
        return index + (newText.length - oldText.length);
    }
    return prefix;
}