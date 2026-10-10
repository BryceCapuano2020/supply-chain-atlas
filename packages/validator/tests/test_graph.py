"""Strongly connected components and example cycles, without recursion."""

from __future__ import annotations

from scv_validator.graph import example_cycle, strongly_connected


def _components(graph: dict[str, list[str]]) -> list[set[str]]:
    return [set(component) for component in strongly_connected(graph)]


def test_dag_has_only_singleton_components() -> None:
    found = _components({"a": ["b"], "b": ["c"], "c": []})
    assert sorted(found, key=sorted) == [{"a"}, {"b"}, {"c"}]


def test_two_cycles_and_a_bridge_are_separate_components() -> None:
    graph = {"a": ["b"], "b": ["a", "c"], "c": ["d"], "d": ["c"]}
    components = _components(graph)
    assert {"a", "b"} in components
    assert {"c", "d"} in components
    assert len(components) == 2


def test_components_come_out_successors_first() -> None:
    graph = {"top": ["bottom"], "bottom": []}
    assert strongly_connected(graph) == [["bottom"], ["top"]]


def test_missing_successor_keys_are_treated_as_sinks() -> None:
    assert _components({"a": ["ghost"]}) == [{"ghost"}, {"a"}]


def test_long_chain_does_not_recurse() -> None:
    size = 50_000
    graph = {str(i): [str(i + 1)] for i in range(size)}
    graph[str(size)] = []
    assert len(strongly_connected(graph)) == size + 1


def test_example_cycle_closes_on_its_start() -> None:
    graph = {"a": ["b"], "b": ["c"], "c": ["a"]}
    assert example_cycle("a", {"a", "b", "c"}, graph) == ["a", "b", "c", "a"]


def test_self_loop_is_a_cycle_of_one() -> None:
    assert example_cycle("a", {"a"}, {"a": ["a"]}) == ["a", "a"]


def test_example_cycle_stays_inside_members() -> None:
    graph = {"a": ["x", "b"], "x": ["a"], "b": ["a"]}
    assert example_cycle("a", {"a", "b"}, graph) == ["a", "b", "a"]


def test_no_cycle_through_start_gives_empty_list() -> None:
    assert example_cycle("a", {"a", "b"}, {"a": ["b"], "b": []}) == []
