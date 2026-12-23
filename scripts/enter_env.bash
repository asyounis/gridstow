#!/usr/bin/env bash
# Source this file so activation persists in the caller's shell.
if [[ -n ${ZSH_VERSION:-} ]]; then
    _gridfinity_script=${(%):-%x}
elif [[ ${BASH_SOURCE[0]} != "$0" ]]; then
    _gridfinity_script=${BASH_SOURCE[0]}
else
    echo "Use source scripts/enter_env.bash to activate the environment." >&2
    exit 1
fi

_gridfinity_activate="$(dirname "$_gridfinity_script")/../.venv/bin/activate"
unset _gridfinity_script
if [[ ! -f $_gridfinity_activate ]]; then
    unset _gridfinity_activate
    echo "Run ./scripts/make_env.bash first." >&2
    return 1
fi
source "$_gridfinity_activate"
unset _gridfinity_activate
